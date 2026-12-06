const Patient = require("../models/Patient");
const Prescription = require("../models/Prescription");
const Appointment = require("../models/Appointment");
const FamilyRelationship = require("../models/FamilyRelationship");
const PatientCheckIn = require("../models/PatientCheckIn");
const MedicalRecord = require("../models/MedicalRecord");
const CareTimelineEvent = require("../models/CareTimelineEvent");
const Notification = require("../models/Notification");
const ApiError = require("../utils/ApiError");
const { sendSuccess } = require("../utils/response");
const { verifyPatientAccess } = require("../middleware/accessControl");
const { getDailyMedicationTimeline } = require("../services/medicationService");
const { emitCareTimelineEvent } = require("../services/careCoordinationService");
const { recordAudit } = require("../services/auditService");
const { sanitizeString } = require("../validators/validators");

/**
 * GET /api/v1/patients/me/overview
 * Patient dashboard overview aggregating real MongoDB data.
 */
exports.getMyOverview = async (req, res, next) => {
  try {
    const patient = await Patient.findById(req.auth.profileId)
      .populate("primaryDoctorId", "name specialty phone address consultationFee availableHours")
      .populate("assignedNurseId", "name department shift phone")
      .lean();

    if (!patient) {
      throw new ApiError(404, "Patient profile not found");
    }

    const todayStr = new Date().toISOString().slice(0, 10);

    const [upcomingAppointments, recentPrescriptions, medTimeline, authorizedFamily, recentNotifications, timeline] =
      await Promise.all([
        Appointment.find({
          patientId: patient._id,
          date: { $gte: todayStr },
          status: { $in: ["Pending", "Approved", "Rescheduled"] }
        })
          .populate("doctorId", "name specialty phone address")
          .sort({ date: 1 })
          .limit(5)
          .lean(),
        Prescription.find({ patientId: patient._id })
          .sort({ prescriptionDate: -1 })
          .limit(5)
          .lean(),
        getDailyMedicationTimeline(patient._id),
        FamilyRelationship.find({
          patientId: patient._id,
          consentStatus: "ACTIVE"
        })
          .populate("familyUserId", "name email phone")
          .lean(),
        Notification.find({ recipientUserId: req.auth.userId })
          .sort({ createdAt: -1 })
          .limit(8)
          .lean(),
        CareTimelineEvent.find({ patientId: patient._id })
          .sort({ createdAt: -1 })
          .limit(12)
          .lean()
      ]);

    return sendSuccess(res, {
      patient,
      upcomingAppointment: upcomingAppointments[0] || null,
      upcomingAppointments,
      todayMedications: medTimeline.items,
      adherence: medTimeline.adherence,
      recentPrescriptions,
      assignedDoctor: patient.primaryDoctorId || null,
      assignedNurse: patient.assignedNurseId || null,
      familyCaregivers: authorizedFamily,
      recentNotifications,
      timeline
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/patients/:patientId
 * Complete authorized patient profile for Patient, assigned Doctor, or assigned Nurse.
 * Family members must use family-scoped endpoints or respect consent scopes.
 */
exports.getPatientDetails = async (req, res, next) => {
  try {
    const { patientId } = req.params;
    const { patient, relationship } = await verifyPatientAccess(req.auth, patientId);

    const hydratedPatient = await Patient.findById(patient._id)
      .populate("primaryDoctorId", "name specialty phone address")
      .populate("assignedNurseId", "name department shift phone")
      .lean();

    if (req.auth.role === "FAMILY_MEMBER") {
      // Strictly filter fields according to consent permissions
      const perms = relationship.permissions || {};
      const safeProfile = {
        _id: hydratedPatient._id,
        name: hydratedPatient.name,
        age: hydratedPatient.age,
        gender: hydratedPatient.gender,
        bloodGroup: hydratedPatient.bloodGroup,
        carePriority: hydratedPatient.carePriority,
        primaryDoctorId: hydratedPatient.primaryDoctorId,
        assignedNurseId: hydratedPatient.assignedNurseId,
        vitals: hydratedPatient.vitals
      };

      const [prescriptions, appointments, medTimeline, checkIns] = await Promise.all([
        perms.prescriptions
          ? Prescription.find({ patientId: patient._id }).sort({ prescriptionDate: -1 }).lean()
          : Promise.resolve([]),
        perms.appointments
          ? Appointment.find({ patientId: patient._id }).populate("doctorId", "name specialty").sort({ date: -1 }).lean()
          : Promise.resolve([]),
        perms.medications
          ? getDailyMedicationTimeline(patient._id)
          : Promise.resolve({ items: [], adherence: null }),
        perms.careUpdates
          ? PatientCheckIn.find({ patientId: patient._id }).populate("nurseId", "name").sort({ checkInDate: -1 }).limit(10).lean()
          : Promise.resolve([])
      ]);

      if (perms.medicalHistory) {
        safeProfile.medicalHistory = hydratedPatient.medicalHistory;
        safeProfile.allergies = hydratedPatient.allergies;
        safeProfile.importantHealthInfo = hydratedPatient.importantHealthInfo;
      }
      if (perms.emergencyContacts) {
        safeProfile.emergencyContact = hydratedPatient.emergencyContact;
        safeProfile.phone = hydratedPatient.phone;
      }

      return sendSuccess(res, {
        patient: safeProfile,
        permissions: perms,
        prescriptions,
        appointments,
        todayMedications: medTimeline.items,
        adherence: medTimeline.adherence,
        checkIns
      });
    }

    // Full clinical workspace for Patient, assigned Doctor, assigned Nurse
    const [prescriptions, appointments, medTimeline, checkIns, records, timeline, familyLinks] =
      await Promise.all([
        Prescription.find({ patientId: patient._id }).sort({ prescriptionDate: -1 }).lean(),
        Appointment.find({ patientId: patient._id })
          .populate("doctorId", "name specialty phone")
          .sort({ date: -1 })
          .lean(),
        getDailyMedicationTimeline(patient._id),
        PatientCheckIn.find({ patientId: patient._id })
          .populate("nurseId", "name department")
          .sort({ checkInDate: -1 })
          .limit(15)
          .lean(),
        MedicalRecord.find({ patientId: patient._id })
          .sort({ recordDate: -1, createdAt: -1 })
          .lean(),
        CareTimelineEvent.find({ patientId: patient._id })
          .sort({ createdAt: -1 })
          .limit(30)
          .lean(),
        FamilyRelationship.find({ patientId: patient._id, consentStatus: "ACTIVE" })
          .populate("familyUserId", "name email phone")
          .lean()
      ]);

    const filteredRecords =
      req.auth.role === "DOCTOR"
        ? records
        : records.filter((r) => r.visibility !== "DOCTOR_ONLY" || req.auth.role === "PATIENT");

    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: req.auth.role,
      actorEmail: req.auth.user.email,
      action: "VIEW_PATIENT_RECORD",
      resourceType: "Patient",
      resourceId: patient._id,
      patientId: patient._id,
      ipAddress: req.ip
    });

    return sendSuccess(res, {
      patient: hydratedPatient,
      prescriptions,
      appointments,
      todayMedications: medTimeline.items,
      adherence: medTimeline.adherence,
      checkIns,
      medicalRecords: filteredRecords,
      timeline,
      familyLinks
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/v1/patients/:patientId/medical-profile
 * Patient or Doctor updates allergies, medical history, blood group, emergency contact.
 */
exports.updateMedicalProfile = async (req, res, next) => {
  try {
    const { patientId } = req.params;
    const { patient } = await verifyPatientAccess(req.auth, patientId);

    if (!["PATIENT", "DOCTOR"].includes(req.auth.role)) {
      throw new ApiError(403, "Only the patient or authorized doctor may modify core medical history");
    }

    const { allergies, medicalHistory, bloodGroup, importantHealthInfo, emergencyContact } = req.body;
    if (Array.isArray(allergies)) patient.allergies = allergies.map((a) => sanitizeString(a, 100)).filter(Boolean);
    if (Array.isArray(medicalHistory)) {
      patient.medicalHistory = medicalHistory.map((m) => sanitizeString(m, 120)).filter(Boolean);
    }
    if (bloodGroup) patient.bloodGroup = bloodGroup;
    if (importantHealthInfo !== undefined) {
      patient.importantHealthInfo = sanitizeString(importantHealthInfo, 1000);
    }
    if (emergencyContact && typeof emergencyContact === "object") {
      patient.emergencyContact = {
        name: sanitizeString(emergencyContact.name, 100),
        relationship: sanitizeString(emergencyContact.relationship, 60),
        phone: sanitizeString(emergencyContact.phone, 30)
      };
    }

    await patient.save();

    await emitCareTimelineEvent({
      patientId: patient._id,
      eventType: "MEDICAL_PROFILE_UPDATED",
      title: "Medical Profile Updated",
      description: `${req.auth.user.name} (${req.auth.role}) updated patient allergies/conditions.`,
      initiatingUserId: req.auth.userId,
      initiatingRole: req.auth.role,
      initiatingName: req.auth.user.name,
      visibilityCategory: "CLINICAL"
    });

    return sendSuccess(res, { patient }, "Medical profile updated");
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/patients/:patientId/vitals
 * Record vitals (Patient, Doctor, Nurse).
 */
exports.logVitals = async (req, res, next) => {
  try {
    const { patientId } = req.params;
    const { patient } = await verifyPatientAccess(req.auth, patientId);

    if (!["PATIENT", "DOCTOR", "NURSE"].includes(req.auth.role)) {
      throw new ApiError(403, "Not authorized to record clinical vitals");
    }

    const { bloodPressure, bloodSugar, heartRate, weight, spo2, temperature } = req.body;

    const newVitals = {
      bloodPressure: sanitizeString(bloodPressure, 40) || patient.vitals?.bloodPressure || "120/80 mmHg",
      bloodSugar: sanitizeString(bloodSugar, 40) || patient.vitals?.bloodSugar || "95 mg/dL",
      heartRate: sanitizeString(heartRate, 40) || patient.vitals?.heartRate || "72 bpm",
      weight: sanitizeString(weight, 40) || patient.vitals?.weight || "68 kg",
      spo2: sanitizeString(spo2, 20) || patient.vitals?.spo2 || "98%",
      temperature: sanitizeString(temperature, 20) || patient.vitals?.temperature || "98.4 °F",
      lastUpdated: new Date()
    };

    patient.vitals = newVitals;
    patient.vitalsHistory.push({
      ...newVitals,
      recordedByUserId: req.auth.userId,
      recordedByRole: req.auth.role,
      recordedAt: new Date()
    });
    if (patient.vitalsHistory.length > 60) {
      patient.vitalsHistory = patient.vitalsHistory.slice(-60);
    }
    await patient.save();

    await emitCareTimelineEvent({
      patientId: patient._id,
      eventType: "VITALS_LOGGED",
      title: "Health Vitals Recorded",
      description: `BP: ${newVitals.bloodPressure}, Sugar: ${newVitals.bloodSugar}, HR: ${newVitals.heartRate}`,
      initiatingUserId: req.auth.userId,
      initiatingRole: req.auth.role,
      initiatingName: req.auth.user.name,
      visibilityCategory: "CARE_UPDATE",
      notifyRoles: req.auth.role === "PATIENT" ? ["NURSE", "DOCTOR"] : ["PATIENT"],
      notificationType: "DOCTOR_UPDATE",
      notificationTitle: `Vitals Update: ${patient.name}`,
      notificationMessage: `${req.auth.user.name} logged vitals (BP ${newVitals.bloodPressure}, Sugar ${newVitals.bloodSugar}).`,
      familyScope: "careUpdates"
    });

    return sendSuccess(res, { vitals: patient.vitals, vitalsHistory: patient.vitalsHistory }, "Vitals saved");
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/patients/:patientId/symptoms
 * Patient reports symptoms or well-being update for the care team.
 */
exports.reportSymptoms = async (req, res, next) => {
  try {
    const { patientId } = req.params;
    const { patient } = await verifyPatientAccess(req.auth, patientId);

    const symptoms = sanitizeString(req.body.symptoms, 500);
    const severity = sanitizeString(req.body.severity, 30) || "MODERATE";
    if (!symptoms) {
      throw new ApiError(400, "Please describe the symptoms");
    }

    await emitCareTimelineEvent({
      patientId: patient._id,
      eventType: "SYMPTOM_REPORTED",
      title: `Symptom Reported (${severity})`,
      description: symptoms,
      initiatingUserId: req.auth.userId,
      initiatingRole: req.auth.role,
      initiatingName: req.auth.user.name,
      visibilityCategory: "CLINICAL",
      metadata: { severity },
      notifyRoles: ["NURSE", "DOCTOR"],
      notificationType: "DOCTOR_UPDATE",
      notificationTitle: `Patient Symptom Update: ${patient.name}`,
      notificationMessage: `${patient.name} reported (${severity}): ${symptoms}`,
      notificationPriority: severity === "HIGH" ? "HIGH" : "NORMAL"
    });

    return sendSuccess(res, null, "Symptoms shared with your care team", 201);
  } catch (err) {
    next(err);
  }
};
