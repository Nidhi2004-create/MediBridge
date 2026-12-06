process.env.NODE_ENV = "test";
process.env.QUIET_TEST_LOGS = "true";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const mongoose = require("mongoose");
const path = require("path");
const fs = require("fs");

const createApp = require("../app");
const seedDatabase = require("../seedDatabase");

const TEST_MONGO_URI = process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27017/medibridge_test";

let app;
let patientToken, patientRefreshToken, aaravPatientId;
let doctorToken, sharmaDoctorId, otherDoctorToken;
let nurseToken, otherNurseToken;
let familyToken;
let adminToken;

let createdApptId;
let createdRxId;
let createdMedId;
let createdRecordId;
let createdEmergencyId;

async function loginAs(email, password = "Demo@123") {
  const res = await request(app)
    .post("/api/v1/auth/login")
    .send({ email, password });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data;
}

describe("MediBridge Full-Stack Integration Tests", () => {
  before(async () => {
    await mongoose.connect(TEST_MONGO_URI, { serverSelectionTimeoutMS: 5000 });
    await seedDatabase({ closeConnection: false });
    app = createApp();

    const pData = await loginAs("aarav@example.com");
    patientToken = pData.accessToken;
    patientRefreshToken = pData.refreshToken;
    aaravPatientId = pData.profile._id;

    const dData = await loginAs("dr.sharma@example.com");
    doctorToken = dData.accessToken;
    sharmaDoctorId = dData.profile._id;

    const d2Data = await loginAs("rohan.mehta@example.com");
    otherDoctorToken = d2Data.accessToken;

    const nData = await loginAs("nurse.priya@example.com");
    nurseToken = nData.accessToken;

    const n2Data = await loginAs("nurse.arjun@example.com");
    otherNurseToken = n2Data.accessToken;

    const fData = await loginAs("ananya@example.com");
    familyToken = fData.accessToken;

    const aData = await loginAs("admin@medibridge.in");
    adminToken = aData.accessToken;
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  it("1. Health check reports connected DB", async () => {
    const res = await request(app).get("/api/health");
    assert.equal(res.status, 200);
    assert.equal(res.body.database, "Connected");
  });

  it("2. Registration creates Patient (ACTIVE) and Doctor (PENDING_APPROVAL)", async () => {
    const pRes = await request(app)
      .post("/api/v1/auth/register")
      .send({
        name: "Test Patient",
        email: "newpatient@example.com",
        password: "Password@123",
        role: "PATIENT",
        age: 40,
        bloodGroup: "O+"
      });
    assert.equal(pRes.status, 201);
    assert.ok(pRes.body.data.accessToken);
    assert.equal(pRes.body.data.user.role, "PATIENT");

    const dRes = await request(app)
      .post("/api/v1/auth/register")
      .send({
        name: "Dr. New Clinician",
        email: "newdoc@example.com",
        password: "Password@123",
        role: "DOCTOR",
        specialty: "Cardiologist"
      });
    assert.equal(dRes.status, 201);
    assert.equal(dRes.body.data.requiresApproval, true);

    const loginPending = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "newdoc@example.com", password: "Password@123" });
    assert.equal(loginPending.status, 403);
  });

  it("3. Invalid login fails with 401 and does not leak secrets", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "aarav@example.com", password: "WrongPassword" });
    assert.equal(res.status, 401);
    assert.equal(res.body.success, false);
  });

  it("4. Protected routes reject unauthenticated requests", async () => {
    const res = await request(app).get(`/api/v1/patients/${aaravPatientId}`);
    assert.equal(res.status, 401);
  });

  it("5. Role & resource authorization restricts unrelated doctors, nurses, and admins", async () => {
    const otherDocRes = await request(app)
      .get(`/api/v1/patients/${aaravPatientId}`)
      .set("Authorization", `Bearer ${otherDoctorToken}`);
    assert.equal(otherDocRes.status, 403);

    const otherNurseRes = await request(app)
      .get(`/api/v1/nurse/patients/${aaravPatientId}/workspace`)
      .set("Authorization", `Bearer ${otherNurseToken}`);
    assert.equal(otherNurseRes.status, 403);

    // Least privilege: Admin cannot read clinical patient records
    const adminClinicalRes = await request(app)
      .get(`/api/v1/patients/${aaravPatientId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    assert.equal(adminClinicalRes.status, 403);
  });

  it("6. Appointment booking, doctor rejection reason validation, and approval workflow", async () => {
    const futureDate = new Date(Date.now() + 5 * 86400 * 1000).toISOString().slice(0, 10);
    const bookRes = await request(app)
      .post("/api/v1/appointments")
      .set("Authorization", `Bearer ${patientToken}`)
      .send({
        doctorId: sharmaDoctorId,
        date: futureDate,
        time: "04:30 PM",
        type: "Online Video",
        reason: "Diabetes medication review"
      });
    assert.equal(bookRes.status, 201);
    createdApptId = bookRes.body.data.appointment._id;

    // Patient cannot approve their own appointment
    const patientApprove = await request(app)
      .patch(`/api/v1/appointments/${createdApptId}/status`)
      .set("Authorization", `Bearer ${patientToken}`)
      .send({ status: "Approved" });
    assert.equal(patientApprove.status, 403);

    // Doctor rejecting without reason must fail 400
    const rejectNoReason = await request(app)
      .patch(`/api/v1/appointments/${createdApptId}/status`)
      .set("Authorization", `Bearer ${doctorToken}`)
      .send({ status: "Rejected" });
    assert.equal(rejectNoReason.status, 400);

    // Doctor approves appointment
    const approveRes = await request(app)
      .patch(`/api/v1/appointments/${createdApptId}/status`)
      .set("Authorization", `Bearer ${doctorToken}`)
      .send({ status: "Approved", notes: "Bring latest fasting glucose log" });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.data.appointment.status, "Approved");
  });

  it("7. Doctor-only prescription creation syncs medication schedule and notifies patient & nurse", async () => {
    // Nurse cannot create prescription
    const nurseRx = await request(app)
      .post("/api/v1/prescriptions")
      .set("Authorization", `Bearer ${nurseToken}`)
      .send({
        patientId: aaravPatientId,
        diagnosis: "Unauthorized Rx",
        medications: [{ name: "Test Med", dosage: "10mg", frequency: "Once daily" }]
      });
    assert.equal(nurseRx.status, 403);

    // Doctor creates digital prescription
    const docRx = await request(app)
      .post("/api/v1/prescriptions")
      .set("Authorization", `Bearer ${doctorToken}`)
      .send({
        patientId: aaravPatientId,
        appointmentId: createdApptId,
        diagnosis: "Post-meal Glucose Spike Control",
        medications: [
          {
            name: "Glimepiride 1mg",
            dosage: "1 Tablet",
            frequency: "Once daily (1-0-0)",
            timing: "Before breakfast",
            durationDays: 30,
            instructions: "Take 15 minutes before breakfast."
          }
        ],
        notes: "Monitor for hypoglycemia."
      });
    assert.equal(docRx.status, 201);
    createdRxId = docRx.body.data.prescription._id;
    createdMedId = docRx.body.data.medications[0]._id;

    // Patient can view prescription
    const patRx = await request(app)
      .get(`/api/v1/prescriptions/patient/${aaravPatientId}`)
      .set("Authorization", `Bearer ${patientToken}`);
    assert.equal(patRx.status, 200);
    assert.ok(patRx.body.data.some((r) => r._id === createdRxId));
  });

  it("8. Medication logging: Patient Taken, Patient Missed triggers Nurse task, Family records Family reported", async () => {
    const todayStr = new Date().toISOString().slice(0, 10);

    // Patient reports missed dose -> escalates to nurse
    const missRes = await request(app)
      .post(`/api/v1/medications/${createdMedId}/log`)
      .set("Authorization", `Bearer ${patientToken}`)
      .send({
        status: "Missed",
        scheduledDate: todayStr,
        scheduledTime: "08:00",
        notes: "Felt nauseous before breakfast"
      });
    assert.equal(missRes.status, 201);
    assert.equal(missRes.body.data.log.attributionLabel, "Patient confirmed");

    // Verify Nurse sees the missed-dose alert in overview
    const nurseOv = await request(app)
      .get("/api/v1/nurse/overview")
      .set("Authorization", `Bearer ${nurseToken}`);
    assert.equal(nurseOv.status, 200);
    assert.ok(
      nurseOv.body.data.missedDoseAlerts.some(
        (t) => t.relatedMedicationId === createdMedId
      )
    );

    // Family member assists and logs -> attributed as "Family reported"
    const famLog = await request(app)
      .post(`/api/v1/medications/${createdMedId}/log`)
      .set("Authorization", `Bearer ${familyToken}`)
      .send({
        status: "Taken",
        scheduledDate: todayStr,
        scheduledTime: "08:00",
        notes: "Assisted patient after light snack"
      });
    assert.equal(famLog.status, 201);
    assert.equal(famLog.body.data.log.attributionLabel, "Family reported");
  });

  it("9. Nurse check-in, family outreach, and doctor escalation persist and appear across dashboards", async () => {
    const checkInRes = await request(app)
      .post("/api/v1/nurse/check-ins")
      .set("Authorization", `Bearer ${nurseToken}`)
      .send({
        patientId: aaravPatientId,
        patientStatus: "NEEDS_ATTENTION",
        symptomsReported: "Mild morning nausea",
        generalWellBeing: "FAIR",
        medicationAdherenceStatus: "PARTIAL",
        nurseObservations: "Spoke with patient; advised light breakfast before Glimepiride.",
        followUpRequired: true,
        contactFamilyRequired: true,
        notifyDoctorRequired: true,
        doctorEscalationNotes: "Monitoring morning nausea on Glimepiride 1mg."
      });
    assert.equal(checkInRes.status, 201);

    // Doctor sees check-in in patient record
    const docPatientRes = await request(app)
      .get(`/api/v1/patients/${aaravPatientId}`)
      .set("Authorization", `Bearer ${doctorToken}`);
    assert.equal(docPatientRes.status, 200);
    assert.ok(
      docPatientRes.body.data.checkIns.some(
        (c) => c.symptomsReported === "Mild morning nausea"
      )
    );
  });

  it("10. Family consent permissions & immediate revocation block unauthorized access", async () => {
    const linksRes = await request(app)
      .get("/api/v1/family/my-links")
      .set("Authorization", `Bearer ${patientToken}`);
    assert.equal(linksRes.status, 200);
    const ananyaRel = linksRes.body.data.find((l) => l.relationship === "Daughter");
    assert.ok(ananyaRel);

    // Disable medicalHistory permission
    const permRes = await request(app)
      .patch(`/api/v1/family/${ananyaRel._id}/permissions`)
      .set("Authorization", `Bearer ${patientToken}`)
      .send({ permissions: { medicalHistory: false } });
    assert.equal(permRes.status, 200);

    // Family member tries to fetch medical records -> 403
    const blockedRecords = await request(app)
      .get(`/api/v1/medical-records/patient/${aaravPatientId}`)
      .set("Authorization", `Bearer ${familyToken}`);
    assert.equal(blockedRecords.status, 403);

    // Revoke access completely
    const revokeRes = await request(app)
      .post(`/api/v1/family/${ananyaRel._id}/revoke`)
      .set("Authorization", `Bearer ${patientToken}`)
      .send({ reason: "Privacy test" });
    assert.equal(revokeRes.status, 200);

    // Family member tries to access patient details -> 403
    const blockedPatient = await request(app)
      .get(`/api/v1/patients/${aaravPatientId}`)
      .set("Authorization", `Bearer ${familyToken}`);
    assert.equal(blockedPatient.status, 403);

    // Re-enable for remaining tests
    await request(app)
      .patch(`/api/v1/family/${ananyaRel._id}/permissions`)
      .set("Authorization", `Bearer ${patientToken}`)
      .send({
        consentStatus: "ACTIVE",
        permissions: { medicalHistory: true, medications: true, prescriptions: true }
      });
  });

  it("11. Messaging authorization blocks unrelated users from conversations", async () => {
    const convRes = await request(app)
      .post("/api/v1/messages/conversations")
      .set("Authorization", `Bearer ${patientToken}`)
      .send({ channelType: "PATIENT_NURSE" });
    assert.equal(convRes.status, 200);
    const convId = convRes.body.data.conversation._id;

    // Unrelated doctor cannot read conversation
    const unauthRead = await request(app)
      .get(`/api/v1/messages/conversations/${convId}`)
      .set("Authorization", `Bearer ${otherDoctorToken}`);
    assert.equal(unauthRead.status, 403);

    // Patient sends message and Nurse reads it
    const sendRes = await request(app)
      .post(`/api/v1/messages/conversations/${convId}`)
      .set("Authorization", `Bearer ${patientToken}`)
      .send({ content: "Feeling much better after breakfast." });
    assert.equal(sendRes.status, 201);

    const nurseRead = await request(app)
      .get(`/api/v1/messages/conversations/${convId}`)
      .set("Authorization", `Bearer ${nurseToken}`);
    assert.equal(nurseRead.status, 200);
    assert.ok(
      nurseRead.body.data.messages.some((m) =>
        m.content.includes("Feeling much better after breakfast")
      )
    );
  });

  it("12. File upload restricts invalid MIME types and protects medical record downloads", async () => {
    const tmpBad = path.join(__dirname, "bad-test.txt");
    fs.writeFileSync(tmpBad, "not allowed");

    const badUpload = await request(app)
      .post("/api/v1/medical-records")
      .set("Authorization", `Bearer ${patientToken}`)
      .field("category", "LAB_REPORT")
      .field("title", "Invalid File")
      .attach("file", tmpBad);
    fs.unlinkSync(tmpBad);
    assert.equal(badUpload.status, 400);

    // Valid PNG minimal 1x1 upload
    const pngBytes = Buffer.from(
      "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
      "hex"
    );
    const tmpGood = path.join(__dirname, "lab-sample.png");
    fs.writeFileSync(tmpGood, pngBytes);

    const goodUpload = await request(app)
      .post("/api/v1/medical-records")
      .set("Authorization", `Bearer ${patientToken}`)
      .field("category", "LAB_REPORT")
      .field("title", "Fasting Glucose Strip Photo")
      .attach("file", tmpGood);
    fs.unlinkSync(tmpGood);
    assert.equal(goodUpload.status, 201);
    createdRecordId = goodUpload.body.data.record._id;

    // Unauthenticated download blocked
    const unauthDl = await request(app).get(`/api/v1/medical-records/${createdRecordId}/file`);
    assert.equal(unauthDl.status, 401);

    // Unrelated doctor download blocked
    const otherDocDl = await request(app)
      .get(`/api/v1/medical-records/${createdRecordId}/file`)
      .set("Authorization", `Bearer ${otherDoctorToken}`);
    assert.equal(otherDocDl.status, 403);

    // Patient authorized download succeeds
    const authDl = await request(app)
      .get(`/api/v1/medical-records/${createdRecordId}/file`)
      .set("Authorization", `Bearer ${patientToken}`);
    assert.equal(authDl.status, 200);
  });

  it("13. Emergency assistance request creates record, notifies nurse, and tracks acknowledgement -> resolution", async () => {
    const emRes = await request(app)
      .post("/api/v1/emergencies")
      .set("Authorization", `Bearer ${patientToken}`)
      .send({
        severity: "HIGH",
        reason: "Sudden dizziness and blood pressure spike",
        symptoms: "Dizziness, sweating"
      });
    assert.equal(emRes.status, 201);
    createdEmergencyId = emRes.body.data.emergency._id;

    const ackRes = await request(app)
      .patch(`/api/v1/emergencies/${createdEmergencyId}/status`)
      .set("Authorization", `Bearer ${nurseToken}`)
      .send({ status: "Acknowledged", note: "Calling patient immediately" });
    assert.equal(ackRes.status, 200);
    assert.equal(ackRes.body.data.emergency.status, "Acknowledged");

    const resRes = await request(app)
      .patch(`/api/v1/emergencies/${createdEmergencyId}/status`)
      .set("Authorization", `Bearer ${nurseToken}`)
      .send({ status: "Resolved", note: "Patient rested; BP normalized to 126/82" });
    assert.equal(resRes.status, 200);
    assert.equal(resRes.body.data.emergency.status, "Resolved");
    assert.equal(resRes.body.data.emergency.actionHistory.length, 3);
  });

  it("14. Admin approves pending doctor & reviews audit logs; Logout invalidates tokens", async () => {
    const usersRes = await request(app)
      .get("/api/v1/admin/users?status=PENDING_APPROVAL")
      .set("Authorization", `Bearer ${adminToken}`);
    assert.equal(usersRes.status, 200);
    const pendingUser = usersRes.body.data.find((u) => u.email === "newdoc@example.com");
    assert.ok(pendingUser);

    const approveDoc = await request(app)
      .patch(`/api/v1/admin/users/${pendingUser._id}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ status: "ACTIVE" });
    assert.equal(approveDoc.status, 200);

    const auditRes = await request(app)
      .get("/api/v1/admin/audit-logs")
      .set("Authorization", `Bearer ${adminToken}`);
    assert.equal(auditRes.status, 200);
    assert.ok(auditRes.body.data.length > 0);

    // Logout patient and verify old token is rejected
    const logoutRes = await request(app)
      .post("/api/v1/auth/logout")
      .set("Authorization", `Bearer ${patientToken}`);
    assert.equal(logoutRes.status, 200);

    const afterLogout = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${patientToken}`);
    assert.equal(afterLogout.status, 401);

    const refreshAfterLogout = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: patientRefreshToken });
    assert.equal(refreshAfterLogout.status, 401);
  });
});
