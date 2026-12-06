const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const env = require("./config/env");
const connectDB = require("./config/db");

const User = require("./models/User");
const Patient = require("./models/Patient");
const Doctor = require("./models/Doctor");
const Nurse = require("./models/Nurse");
const FamilyRelationship = require("./models/FamilyRelationship");
const FamilyContactLog = require("./models/FamilyContactLog");
const Appointment = require("./models/Appointment");
const Prescription = require("./models/Prescription");
const Medication = require("./models/Medication");
const MedicationLog = require("./models/MedicationLog");
const MedicalRecord = require("./models/MedicalRecord");
const CarePlan = require("./models/CarePlan");
const CareTask = require("./models/CareTask");
const PatientCheckIn = require("./models/PatientCheckIn");
const CareTimelineEvent = require("./models/CareTimelineEvent");
const Conversation = require("./models/Conversation");
const Message = require("./models/Message");
const Notification = require("./models/Notification");
const EmergencyRequest = require("./models/EmergencyRequest");
const AuditLog = require("./models/AuditLog");
const DietPlan = require("./models/DietPlan");
const PlatformSetting = require("./models/PlatformSetting");

async function seedDatabase(options = { closeConnection: true }) {
  if (env.NODE_ENV === "production" && !process.argv.includes("--force")) {
    throw new Error("Refusing to seed production database without --force flag.");
  }

  if (mongoose.connection.readyState !== 1) {
    await connectDB();
  }

  await Promise.all([
    User.deleteMany({}),
    Patient.deleteMany({}),
    Doctor.deleteMany({}),
    Nurse.deleteMany({}),
    FamilyRelationship.deleteMany({}),
    FamilyContactLog.deleteMany({}),
    Appointment.deleteMany({}),
    Prescription.deleteMany({}),
    Medication.deleteMany({}),
    MedicationLog.deleteMany({}),
    MedicalRecord.deleteMany({}),
    CarePlan.deleteMany({}),
    CareTask.deleteMany({}),
    PatientCheckIn.deleteMany({}),
    CareTimelineEvent.deleteMany({}),
    Conversation.deleteMany({}),
    Message.deleteMany({}),
    Notification.deleteMany({}),
    EmergencyRequest.deleteMany({}),
    AuditLog.deleteMany({}),
    DietPlan.deleteMany({}),
    PlatformSetting.deleteMany({})
  ]);

  const demoPassHash = await bcrypt.hash("Demo@123", 10);

  // 1. Admin Account
  const adminUser = await User.create({
    name: "Siddharth Rao (Platform Admin)",
    email: "admin@medibridge.in",
    username: "admin@medibridge.in",
    passwordHash: demoPassHash,
    role: "ADMIN",
    phone: "+91-9800000001",
    status: "ACTIVE"
  });

  // 2. Doctors
  const doctorSeeds = [
    {
      name: "Dr. Sharma",
      email: "dr.sharma@example.com",
      specialty: "General Physician",
      qualification: "MBBS, MD (Internal Medicine)",
      registrationNumber: "MCI-44102",
      phone: "+91-9876543211",
      address: "Apollo Care Clinic, Bandra West, Mumbai",
      experience: "14 years",
      consultationFee: 600,
      rating: 4.9,
      bio: "Senior Internal Medicine specialist focused on chronic diabetes and hypertension care."
    },
    {
      name: "Dr. Asha Verma",
      email: "asha.verma@example.com",
      specialty: "Cardiologist",
      qualification: "MBBS, DM (Cardiology)",
      registrationNumber: "MCI-51829",
      phone: "+91-9876543210",
      address: "Heart Care Institute, Worli, Mumbai",
      experience: "16 years",
      consultationFee: 850,
      rating: 4.9,
      bio: "Preventive cardiology and geriatric hypertension management."
    },
    {
      name: "Dr. Rohan Mehta",
      email: "rohan.mehta@example.com",
      specialty: "Dermatologist",
      qualification: "MBBS, MD (Dermatology)",
      registrationNumber: "MCI-62910",
      phone: "+91-9123456780",
      address: "Skin & Laser Center, Mumbai",
      experience: "9 years",
      consultationFee: 550,
      rating: 4.8
    },
    {
      name: "Dr. Saira Khan",
      email: "saira.khan@example.com",
      specialty: "Paediatrician",
      qualification: "MBBS, MD (Pediatrics)",
      registrationNumber: "MCI-70412",
      phone: "+91-9988776655",
      address: "Children Wellness Clinic, Delhi",
      experience: "10 years",
      consultationFee: 500,
      rating: 4.9
    },
    {
      name: "Dr. Vikram Patel",
      email: "vikram.patel@example.com",
      specialty: "Orthopedic",
      qualification: "MBBS, MS (Orthopedics)",
      registrationNumber: "MCI-81330",
      phone: "+91-9012345678",
      address: "Spine & Joint Hospital, Pune",
      experience: "14 years",
      consultationFee: 700,
      rating: 4.7
    },
    {
      name: "Dr. Neha Gupta",
      email: "neha.gupta@example.com",
      specialty: "Neurologist",
      qualification: "MBBS, DM (Neurology)",
      registrationNumber: "MCI-90221",
      phone: "+91-9001122334",
      address: "Neuro Sciences Center, Bengaluru",
      experience: "11 years",
      consultationFee: 850,
      rating: 4.8
    }
  ];

  const doctors = [];
  const doctorUsers = [];
  for (const d of doctorSeeds) {
    const u = await User.create({
      name: d.name,
      email: d.email,
      username: d.email,
      passwordHash: demoPassHash,
      role: "DOCTOR",
      phone: d.phone,
      status: "ACTIVE"
    });
    const doc = await Doctor.create({
      userId: u._id,
      ...d,
      username: d.email,
      isVerified: true
    });
    doctorUsers.push(u);
    doctors.push(doc);
  }

  // Pending doctor approval for Admin workflow demo
  const pendingDocUser = await User.create({
    name: "Dr. Kabir Sen",
    email: "kabir.sen@example.com",
    username: "kabir.sen@example.com",
    passwordHash: demoPassHash,
    role: "DOCTOR",
    phone: "+91-9811122233",
    status: "PENDING_APPROVAL"
  });
  await Doctor.create({
    userId: pendingDocUser._id,
    name: "Dr. Kabir Sen",
    email: "kabir.sen@example.com",
    username: "kabir.sen@example.com",
    specialty: "Endocrinologist",
    qualification: "MBBS, DM (Endocrinology)",
    registrationNumber: "MCI-99210",
    phone: "+91-9811122233",
    consultationFee: 900,
    isVerified: false
  });

  // 3. Nurses / Care Coordinators
  const nursePriyaUser = await User.create({
    name: "Priya Nair",
    email: "nurse.priya@example.com",
    username: "nurse.priya@example.com",
    passwordHash: demoPassHash,
    role: "NURSE",
    phone: "+91-9820011223",
    status: "ACTIVE"
  });
  const nursePriya = await Nurse.create({
    userId: nursePriyaUser._id,
    name: "Priya Nair",
    email: "nurse.priya@example.com",
    licenseNumber: "RN-MH-20419",
    department: "Chronic Care & Geriatric Coordination",
    shift: "Morning & Day Shift (08:00 AM - 06:00 PM)",
    phone: "+91-9820011223",
    isVerified: true
  });

  const nurseArjunUser = await User.create({
    name: "Arjun Kulkarni",
    email: "nurse.arjun@example.com",
    username: "nurse.arjun@example.com",
    passwordHash: demoPassHash,
    role: "NURSE",
    phone: "+91-9820011999",
    status: "ACTIVE"
  });
  const nurseArjun = await Nurse.create({
    userId: nurseArjunUser._id,
    name: "Arjun Kulkarni",
    email: "nurse.arjun@example.com",
    licenseNumber: "RN-MH-20888",
    department: "Cardiac & Post-Op Follow-Up",
    shift: "Evening Shift (12:00 PM - 09:00 PM)",
    phone: "+91-9820011999",
    isVerified: true
  });

  // 4. Patients
  const mainDoc = doctors[0]; // Dr. Sharma
  const cardioDoc = doctors[1]; // Dr. Asha Verma

  const aaravUser = await User.create({
    name: "Aarav Patel",
    email: "aarav@example.com",
    username: "aarav@example.com",
    passwordHash: demoPassHash,
    role: "PATIENT",
    phone: "+91-9876543210",
    status: "ACTIVE"
  });
  const aarav = await Patient.create({
    userId: aaravUser._id,
    username: "aarav@example.com",
    name: "Aarav Patel",
    age: 67,
    gender: "Male",
    phone: "+91-9876543210",
    bloodGroup: "B+",
    address: "402, Green Meadows, Bandra West, Mumbai",
    allergies: ["Penicillin", "Sulfa drugs"],
    medicalHistory: ["Type 2 Diabetes Mellitus", "Essential Hypertension"],
    importantHealthInfo: "Needs reminder for evening Metformin dose; monitor fasting blood sugar daily.",
    emergencyContact: {
      name: "Ananya Patel",
      relationship: "Daughter",
      phone: "+91-9876500111"
    },
    primaryDoctorId: mainDoc._id,
    authorizedDoctorIds: [mainDoc._id, cardioDoc._id],
    assignedNurseId: nursePriya._id,
    carePriority: "HIGH",
    vitals: {
      bloodPressure: "128/82 mmHg",
      bloodSugar: "118 mg/dL",
      heartRate: "74 bpm",
      weight: "72 kg",
      spo2: "98%",
      temperature: "98.4 °F",
      lastUpdated: new Date()
    },
    vitalsHistory: [
      {
        bloodPressure: "134/86 mmHg",
        bloodSugar: "126 mg/dL",
        heartRate: "76 bpm",
        weight: "72.4 kg",
        spo2: "98%",
        recordedByUserId: aaravUser._id,
        recordedByRole: "PATIENT",
        recordedAt: new Date(Date.now() - 48 * 3600 * 1000)
      },
      {
        bloodPressure: "128/82 mmHg",
        bloodSugar: "118 mg/dL",
        heartRate: "74 bpm",
        weight: "72 kg",
        spo2: "98%",
        recordedByUserId: aaravUser._id,
        recordedByRole: "PATIENT",
        recordedAt: new Date()
      }
    ],
    lastCheckInAt: new Date(Date.now() - 20 * 3600 * 1000),
    nextFollowUpAt: new Date(Date.now() + 24 * 3600 * 1000)
  });

  const vikramUser = await User.create({
    name: "Vikram Das",
    email: "vikram@example.com",
    username: "vikram@example.com",
    passwordHash: demoPassHash,
    role: "PATIENT",
    phone: "+91-9000000001",
    status: "ACTIVE"
  });
  const vikram = await Patient.create({
    userId: vikramUser._id,
    username: "vikram@example.com",
    name: "Vikram Das",
    age: 54,
    gender: "Male",
    phone: "+91-9000000001",
    bloodGroup: "O+",
    address: "Andheri East, Mumbai",
    allergies: ["Aspirin"],
    medicalHistory: ["Hypertension", "Hyperlipidemia"],
    primaryDoctorId: mainDoc._id,
    authorizedDoctorIds: [mainDoc._id, cardioDoc._id],
    assignedNurseId: nursePriya._id,
    carePriority: "MODERATE",
    vitals: {
      bloodPressure: "136/88 mmHg",
      bloodSugar: "102 mg/dL",
      heartRate: "78 bpm",
      weight: "80 kg",
      spo2: "97%",
      temperature: "98.6 °F",
      lastUpdated: new Date()
    }
  });

  const meeraUser = await User.create({
    name: "Meera Patel",
    email: "meera@example.com",
    username: "meera@example.com",
    passwordHash: demoPassHash,
    role: "PATIENT",
    phone: "+91-9822114455",
    status: "ACTIVE"
  });
  const meera = await Patient.create({
    userId: meeraUser._id,
    username: "meera@example.com",
    name: "Meera Patel",
    age: 63,
    gender: "Female",
    phone: "+91-9822114455",
    bloodGroup: "O+",
    address: "402, Green Meadows, Bandra West, Mumbai",
    allergies: [],
    medicalHistory: ["Osteoarthritis", "Mild Hypothyroidism"],
    primaryDoctorId: cardioDoc._id,
    authorizedDoctorIds: [cardioDoc._id, mainDoc._id],
    assignedNurseId: nurseArjun._id,
    carePriority: "ROUTINE"
  });

  // 5. Family Member (Ananya Patel)
  const ananyaUser = await User.create({
    name: "Ananya Patel",
    email: "ananya@example.com",
    username: "ananya@example.com",
    passwordHash: demoPassHash,
    role: "FAMILY_MEMBER",
    phone: "+91-9876500111",
    status: "ACTIVE"
  });

  const ananyaAaravRel = await FamilyRelationship.create({
    patientId: aarav._id,
    familyUserId: ananyaUser._id,
    relationship: "Daughter",
    consentStatus: "ACTIVE",
    permissions: {
      medicalHistory: true,
      prescriptions: true,
      medications: true,
      appointments: true,
      careUpdates: true,
      emergencyContacts: true
    },
    isEmergencyContact: true,
    grantedAt: new Date(Date.now() - 15 * 24 * 3600 * 1000)
  });

  await FamilyRelationship.create({
    patientId: meera._id,
    familyUserId: ananyaUser._id,
    relationship: "Daughter",
    consentStatus: "ACTIVE",
    permissions: {
      medicalHistory: false,
      prescriptions: true,
      medications: true,
      appointments: true,
      careUpdates: true,
      emergencyContacts: true
    },
    isEmergencyContact: true,
    grantedAt: new Date(Date.now() - 10 * 24 * 3600 * 1000)
  });

  // 6. Appointments
  const todayStr = new Date().toISOString().slice(0, 10);
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowStr = tomorrowDate.toISOString().slice(0, 10);

  const apptAaravToday = await Appointment.create({
    doctorId: mainDoc._id,
    patientId: aarav._id,
    patientName: aarav.name,
    patientEmail: aarav.username,
    patientPhone: aarav.phone,
    date: todayStr,
    time: "10:00 AM",
    reason: "Type 2 Diabetes & BP Follow-Up Review",
    type: "In-Person",
    status: "Approved",
    fee: mainDoc.consultationFee,
    bookedByUserId: aaravUser._id
  });

  await Appointment.create({
    doctorId: cardioDoc._id,
    patientId: aarav._id,
    patientName: aarav.name,
    patientEmail: aarav.username,
    patientPhone: aarav.phone,
    date: tomorrowStr,
    time: "11:30 AM",
    reason: "Annual Cardiac Lipid & ECG Review",
    type: "Online Video",
    status: "Pending",
    fee: cardioDoc.consultationFee,
    bookedByUserId: aaravUser._id
  });

  await Appointment.create({
    doctorId: mainDoc._id,
    patientId: vikram._id,
    patientName: vikram.name,
    patientEmail: vikram.username,
    patientPhone: vikram.phone,
    date: todayStr,
    time: "02:00 PM",
    reason: "Blood Pressure Fluctuation Consultation",
    type: "Online Video",
    status: "Pending",
    fee: mainDoc.consultationFee,
    bookedByUserId: vikramUser._id
  });

  // 7. Prescription + Active Medications for Aarav
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - 5);
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + 30);

  const rxAarav = await Prescription.create({
    patientId: aarav._id,
    patientName: aarav.name,
    doctorId: mainDoc._id,
    doctorName: mainDoc.name,
    appointmentId: apptAaravToday._id,
    prescriptionDate: startDate,
    followUpDate: new Date(Date.now() + 14 * 24 * 3600 * 1000),
    diagnosis: "Type 2 Diabetes Mellitus & Essential Hypertension",
    medications: [
      {
        name: "Metformin 500mg",
        dosage: "1 Tablet",
        frequency: "Twice daily (1-0-1)",
        scheduleTimes: ["08:00", "20:00"],
        timing: "After breakfast & dinner",
        durationDays: 30,
        duration: "30 days",
        instructions: "Take with meals to avoid stomach discomfort."
      },
      {
        name: "Telmisartan 40mg",
        dosage: "1 Tablet",
        frequency: "Once daily (1-0-0)",
        scheduleTimes: ["08:30"],
        timing: "Morning after breakfast",
        durationDays: 30,
        duration: "30 days",
        instructions: "Monitor blood pressure daily."
      },
      {
        name: "Atorvastatin 10mg",
        dosage: "1 Tablet",
        frequency: "Once daily (0-0-1)",
        scheduleTimes: ["21:30"],
        timing: "Bedtime",
        durationDays: 30,
        duration: "30 days",
        instructions: "Take at bedtime with water."
      }
    ],
    notes: "Maintain low-GI diabetic diet, walk 25 mins daily, limit sodium <2g/day.",
    status: "Active",
    sourceType: "DIGITAL_DOCTOR"
  });

  const medMetformin = await Medication.create({
    patientId: aarav._id,
    prescriptionId: rxAarav._id,
    doctorId: mainDoc._id,
    doctorName: mainDoc.name,
    name: "Metformin 500mg",
    dosage: "1 Tablet",
    frequency: "Twice daily (1-0-1)",
    scheduleTimes: ["08:00", "20:00"],
    timing: "After breakfast & dinner",
    durationDays: 30,
    startDate,
    endDate,
    specialInstructions: "Take with meals to avoid stomach discomfort."
  });

  const medTelmisartan = await Medication.create({
    patientId: aarav._id,
    prescriptionId: rxAarav._id,
    doctorId: mainDoc._id,
    doctorName: mainDoc.name,
    name: "Telmisartan 40mg",
    dosage: "1 Tablet",
    frequency: "Once daily (1-0-0)",
    scheduleTimes: ["08:30"],
    timing: "Morning after breakfast",
    durationDays: 30,
    startDate,
    endDate,
    specialInstructions: "Monitor blood pressure daily."
  });

  const medAtorvastatin = await Medication.create({
    patientId: aarav._id,
    prescriptionId: rxAarav._id,
    doctorId: mainDoc._id,
    doctorName: mainDoc.name,
    name: "Atorvastatin 10mg",
    dosage: "1 Tablet",
    frequency: "Once daily (0-0-1)",
    scheduleTimes: ["21:30"],
    timing: "Bedtime",
    durationDays: 30,
    startDate,
    endDate,
    specialInstructions: "Take at bedtime with water."
  });

  // Seed historical medication logs (including yesterday's missed evening Metformin)
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().slice(0, 10);

  await MedicationLog.insertMany([
    {
      medicationId: medMetformin._id,
      patientId: aarav._id,
      prescriptionId: rxAarav._id,
      scheduledDate: yesterdayStr,
      scheduledTime: "08:00",
      status: "Taken",
      actionSource: "PATIENT_CONFIRMED",
      attributionLabel: "Patient confirmed",
      recordedByUserId: aaravUser._id,
      recordedByRole: "PATIENT",
      recordedAt: new Date(yesterday.setHours(8, 15))
    },
    {
      medicationId: medTelmisartan._id,
      patientId: aarav._id,
      prescriptionId: rxAarav._id,
      scheduledDate: yesterdayStr,
      scheduledTime: "08:30",
      status: "Taken",
      actionSource: "PATIENT_CONFIRMED",
      attributionLabel: "Patient confirmed",
      recordedByUserId: aaravUser._id,
      recordedByRole: "PATIENT",
      recordedAt: new Date(yesterday.setHours(8, 35))
    },
    {
      medicationId: medMetformin._id,
      patientId: aarav._id,
      prescriptionId: rxAarav._id,
      scheduledDate: yesterdayStr,
      scheduledTime: "20:00",
      status: "Missed",
      actionSource: "SYSTEM_FLAGGED",
      attributionLabel: "System flagged",
      recordedByUserId: aaravUser._id,
      recordedByRole: "PATIENT",
      notes: "Evening dose not confirmed within scheduled window",
      recordedAt: new Date(yesterday.setHours(20, 45))
    },
    {
      medicationId: medAtorvastatin._id,
      patientId: aarav._id,
      prescriptionId: rxAarav._id,
      scheduledDate: yesterdayStr,
      scheduledTime: "21:30",
      status: "Taken",
      actionSource: "FAMILY_REPORTED",
      attributionLabel: "Family reported",
      recordedByUserId: ananyaUser._id,
      recordedByRole: "FAMILY_MEMBER",
      notes: "Assisted father after dinner",
      recordedAt: new Date(yesterday.setHours(21, 40))
    },
    {
      medicationId: medMetformin._id,
      patientId: aarav._id,
      prescriptionId: rxAarav._id,
      scheduledDate: todayStr,
      scheduledTime: "08:00",
      status: "Taken",
      actionSource: "PATIENT_CONFIRMED",
      attributionLabel: "Patient confirmed",
      recordedByUserId: aaravUser._id,
      recordedByRole: "PATIENT",
      recordedAt: new Date()
    },
    {
      medicationId: medTelmisartan._id,
      patientId: aarav._id,
      prescriptionId: rxAarav._id,
      scheduledDate: todayStr,
      scheduledTime: "08:30",
      status: "Taken",
      actionSource: "PATIENT_CONFIRMED",
      attributionLabel: "Patient confirmed",
      recordedByUserId: aaravUser._id,
      recordedByRole: "PATIENT",
      recordedAt: new Date()
    }
  ]);

  // 8. Care Plan, Care Tasks, Check-In & Family Contact Log
  const carePlan = await CarePlan.create({
    patientId: aarav._id,
    doctorId: mainDoc._id,
    nurseId: nursePriya._id,
    prescriptionId: rxAarav._id,
    title: "Diabetes & Hypertension Daily Coordination Schedule",
    goals: [
      "Maintain medication adherence above 90%",
      "Keep fasting blood glucose between 90-120 mg/dL",
      "Daily BP check before morning Telmisartan"
    ],
    monitoringFrequency: "Daily morning check-in & evening dose verification",
    instructions: "Escalate to Dr. Sharma if BP exceeds 145/95 or 2 consecutive doses missed.",
    status: "ACTIVE"
  });

  await CareTask.insertMany([
    {
      patientId: aarav._id,
      carePlanId: carePlan._id,
      assignedNurseId: nursePriya._id,
      createdByUserId: nursePriyaUser._id,
      title: "Missed Dose Follow-up: Metformin 500mg",
      description: `Aarav Patel missed Metformin 500mg (20:00 on ${yesterdayStr}). Check reason and confirm dinner routine.`,
      taskType: "MISSED_DOSE_FOLLOWUP",
      priority: "HIGH",
      status: "PENDING",
      dueAt: new Date(),
      relatedMedicationId: medMetformin._id,
      deduplicationKey: `missed:${aarav._id}:${medMetformin._id}:${yesterdayStr}:20:00`
    },
    {
      patientId: aarav._id,
      carePlanId: carePlan._id,
      assignedNurseId: nursePriya._id,
      createdByUserId: nursePriyaUser._id,
      title: "Morning Glycemic & BP Check-in",
      description: "Verify morning fasting sugar and Telmisartan adherence.",
      taskType: "CHECK_IN",
      priority: "MEDIUM",
      status: "PENDING",
      dueAt: new Date(Date.now() + 2 * 3600 * 1000)
    }
  ]);

  await PatientCheckIn.create({
    patientId: aarav._id,
    nurseId: nursePriya._id,
    checkInDate: new Date(Date.now() - 20 * 3600 * 1000),
    patientStatus: "NEEDS_ATTENTION",
    symptomsReported: "Mild evening fatigue after skipping dinner snack",
    generalWellBeing: "FAIR",
    medicationAdherenceStatus: "MISSED_DOSE",
    additionalConcerns: "Forgot 8:00 PM Metformin dose; contacted daughter Ananya for evening support.",
    nurseObservations: "Spoke with Aarav. Morning BP 128/82 mmHg is stable. Reinforced importance of taking Metformin with dinner.",
    followUpRequired: true,
    nextFollowUpDate: new Date(Date.now() + 24 * 3600 * 1000),
    contactFamilyRequired: true,
    familyContacted: true,
    familyContactNotes: "Notified Ananya Patel via Care Coordination panel.",
    notifyDoctorRequired: true,
    doctorNotified: true,
    doctorEscalationNotes: "Updated Dr. Sharma on single missed evening Metformin dose."
  });

  await FamilyContactLog.create({
    patientId: aarav._id,
    nurseId: nursePriya._id,
    familyRelationshipId: ananyaAaravRel._id,
    familyUserId: ananyaUser._id,
    contactMethod: "ASSISTANCE_REQUEST",
    subject: "Evening Metformin 500mg Reminder Support",
    message: "Hello Ananya, Aarav missed his 8:00 PM Metformin dose yesterday. Could you please check in with him before dinner tonight?",
    responseStatus: "RESPONDED",
    familyResponseNote: "Yes Nurse Priya, I spoke with Dad and stayed with him for his bedtime medicine. I will remind him at 8 PM today.",
    respondedAt: new Date(Date.now() - 12 * 3600 * 1000)
  });

  // 9. Care Timeline Events
  await CareTimelineEvent.insertMany([
    {
      patientId: aarav._id,
      eventType: "PRESCRIPTION_CREATED",
      title: "Digital Prescription Created: Type 2 Diabetes & Hypertension",
      description: "Dr. Sharma prescribed Metformin 500mg, Telmisartan 40mg, and Atorvastatin 10mg.",
      initiatingUserId: doctorUsers[0]._id,
      initiatingRole: "DOCTOR",
      initiatingName: "Dr. Sharma",
      visibilityCategory: "CLINICAL",
      createdAt: new Date(Date.now() - 36 * 3600 * 1000)
    },
    {
      patientId: aarav._id,
      eventType: "CARE_PLAN_CREATED",
      title: "Care Schedule Created by Nurse Priya",
      description: "Daily medication schedule and glycemic monitoring plan configured.",
      initiatingUserId: nursePriyaUser._id,
      initiatingRole: "NURSE",
      initiatingName: "Priya Nair",
      visibilityCategory: "CARE_UPDATE",
      createdAt: new Date(Date.now() - 35 * 3600 * 1000)
    },
    {
      patientId: aarav._id,
      eventType: "MEDICATION_MISSED",
      title: "Missed Medication: Metformin 500mg",
      description: `Metformin 500mg (20:00 on ${yesterdayStr}) was not confirmed. Follow-up task created for Nurse Priya.`,
      initiatingUserId: aaravUser._id,
      initiatingRole: "PATIENT",
      initiatingName: "Aarav Patel",
      visibilityCategory: "MEDICATION",
      createdAt: new Date(Date.now() - 22 * 3600 * 1000)
    },
    {
      patientId: aarav._id,
      eventType: "FAMILY_CONTACTED_BY_NURSE",
      title: "Family Contacted (Ananya Patel)",
      description: "Nurse Priya requested evening Metformin reminder support.",
      initiatingUserId: nursePriyaUser._id,
      initiatingRole: "NURSE",
      initiatingName: "Priya Nair",
      visibilityCategory: "FAMILY_CONTACT",
      createdAt: new Date(Date.now() - 19 * 3600 * 1000)
    },
    {
      patientId: aarav._id,
      eventType: "NURSE_CHECKIN_RECORDED",
      title: "Nurse Check-in Completed (NEEDS_ATTENTION)",
      description: "Nurse Priya checked BP (128/82 mmHg) and updated Dr. Sharma on adherence.",
      initiatingUserId: nursePriyaUser._id,
      initiatingRole: "NURSE",
      initiatingName: "Priya Nair",
      visibilityCategory: "CLINICAL",
      createdAt: new Date(Date.now() - 18 * 3600 * 1000)
    }
  ]);

  // 10. Conversations & Real Messages
  const convPD = await Conversation.create({
    patientId: aarav._id,
    channelType: "PATIENT_DOCTOR",
    title: "Doctor Consultation • Aarav Patel",
    participants: [
      { userId: aaravUser._id, role: "PATIENT", name: "Aarav Patel" },
      { userId: doctorUsers[0]._id, role: "DOCTOR", name: "Dr. Sharma" }
    ],
    lastMessageAt: new Date(Date.now() - 3 * 3600 * 1000),
    lastMessagePreview: "Your BP of 128/82 is stable. Keep taking Telmisartan after breakfast."
  });
  await Message.insertMany([
    {
      conversationId: convPD._id,
      patientId: aarav._id,
      senderId: aaravUser._id,
      senderName: "Aarav Patel",
      senderRole: "PATIENT",
      content: "Good morning Dr. Sharma, my fasting sugar was 118 mg/dL and BP was 128/82 today.",
      readBy: [{ userId: aaravUser._id }, { userId: doctorUsers[0]._id }]
    },
    {
      conversationId: convPD._id,
      patientId: aarav._id,
      senderId: doctorUsers[0]._id,
      senderName: "Dr. Sharma",
      senderRole: "DOCTOR",
      content: "Your BP of 128/82 is stable. Keep taking Telmisartan after breakfast and avoid skipping your evening Metformin.",
      readBy: [{ userId: doctorUsers[0]._id }]
    }
  ]);

  const convPN = await Conversation.create({
    patientId: aarav._id,
    channelType: "PATIENT_NURSE",
    title: "Care Coordinator • Aarav Patel",
    participants: [
      { userId: aaravUser._id, role: "PATIENT", name: "Aarav Patel" },
      { userId: nursePriyaUser._id, role: "NURSE", name: "Priya Nair" }
    ],
    lastMessageAt: new Date(Date.now() - 2 * 3600 * 1000),
    lastMessagePreview: "Remember to take your evening Metformin right after dinner tonight."
  });
  await Message.create({
    conversationId: convPN._id,
    patientId: aarav._id,
    senderId: nursePriyaUser._id,
    senderName: "Priya Nair",
    senderRole: "NURSE",
    content: "Hello Aarav ji, checking in! Remember to take your evening Metformin right after dinner tonight.",
    readBy: [{ userId: nursePriyaUser._id }]
  });

  const convNF = await Conversation.create({
    patientId: aarav._id,
    channelType: "NURSE_FAMILY",
    title: "Family Care Coordination • Aarav Patel",
    participants: [
      { userId: nursePriyaUser._id, role: "NURSE", name: "Priya Nair" },
      { userId: ananyaUser._id, role: "FAMILY_MEMBER", name: "Ananya Patel" }
    ],
    lastMessageAt: new Date(Date.now() - 1 * 3600 * 1000),
    lastMessagePreview: "Thank you Ananya! Let me know once evening dinner and meds are done."
  });
  await Message.insertMany([
    {
      conversationId: convNF._id,
      patientId: aarav._id,
      senderId: nursePriyaUser._id,
      senderName: "Priya Nair",
      senderRole: "NURSE",
      content: "Hi Ananya, Aarav missed his 8 PM Metformin yesterday. Please help verify tonight's dose.",
      readBy: [{ userId: nursePriyaUser._id }, { userId: ananyaUser._id }]
    },
    {
      conversationId: convNF._id,
      patientId: aarav._id,
      senderId: ananyaUser._id,
      senderName: "Ananya Patel",
      senderRole: "FAMILY_MEMBER",
      content: "Will do, Nurse Priya! I will call him at 7:45 PM.",
      readBy: [{ userId: ananyaUser._id }, { userId: nursePriyaUser._id }]
    },
    {
      conversationId: convNF._id,
      patientId: aarav._id,
      senderId: nursePriyaUser._id,
      senderName: "Priya Nair",
      senderRole: "NURSE",
      content: "Thank you Ananya! Let me know once evening dinner and meds are done.",
      readBy: [{ userId: nursePriyaUser._id }]
    }
  ]);

  // 11. Notifications
  await Notification.insertMany([
    {
      recipientUserId: nursePriyaUser._id,
      patientId: aarav._id,
      type: "MISSED_MEDICATION",
      title: "Missed Dose Alert: Aarav Patel",
      message: "Aarav Patel missed Metformin 500mg scheduled at 20:00 yesterday. Follow-up task created.",
      priority: "HIGH",
      isRead: false
    },
    {
      recipientUserId: aaravUser._id,
      patientId: aarav._id,
      type: "APPOINTMENT_APPROVED",
      title: "Appointment Approved",
      message: `Dr. Sharma approved your In-Person consultation for ${todayStr} at 10:00 AM.`,
      priority: "NORMAL",
      isRead: false
    },
    {
      recipientUserId: ananyaUser._id,
      patientId: aarav._id,
      type: "FAMILY_ASSISTANCE_REQUESTED",
      title: "Care Coordinator Outreach",
      message: "Nurse Priya requested reminder assistance for Aarav's evening Metformin dose.",
      priority: "HIGH",
      isRead: false
    },
    {
      recipientUserId: doctorUsers[0]._id,
      patientId: aarav._id,
      type: "DOCTOR_UPDATE",
      title: "Nurse Check-in Update: Aarav Patel",
      message: "Nurse Priya completed a check-in. BP 128/82 stable; 1 missed evening Metformin flagged.",
      priority: "NORMAL",
      isRead: false
    }
  ]);

  // 12. Medical Record Metadata (No fake broken file, metadata entry)
  await MedicalRecord.create({
    patientId: aarav._id,
    uploadedByUserId: doctorUsers[0]._id,
    uploadedByRole: "DOCTOR",
    category: "CONSULTATION_RECORD",
    title: "Baseline HbA1c & Metabolic Panel Summary",
    description: "HbA1c: 6.9%, Fasting Glucose: 118 mg/dL, Serum Creatinine: 0.9 mg/dL. Stable renal function.",
    recordDate: new Date(Date.now() - 5 * 24 * 3600 * 1000),
    visibility: "CARE_TEAM",
    clinicalNotes: "Continue Metformin 500mg BD and review HbA1c in 3 months.",
    verifiedByDoctorId: mainDoc._id
  });

  // 13. Platform Settings
  await PlatformSetting.insertMany([
    {
      key: "missedDoseGraceMinutes",
      value: 30,
      description: "Minutes after scheduled time before an unconfirmed dose is flagged as Missed",
      updatedByUserId: adminUser._id
    },
    {
      key: "requireDoctorVerification",
      value: true,
      description: "Require admin approval for newly registered doctor and nurse accounts",
      updatedByUserId: adminUser._id
    }
  ]);

  console.log("✅ MediBridge Development Seed Complete!");
  console.log("Demo Accounts (Password for all: Demo@123):");
  console.log("  Patient : aarav@example.com");
  console.log("  Doctor  : dr.sharma@example.com");
  console.log("  Nurse   : nurse.priya@example.com");
  console.log("  Family  : ananya@example.com");
  console.log("  Admin   : admin@medibridge.in");

  if (options.closeConnection) {
    await mongoose.connection.close();
  }
}

if (require.main === module) {
  seedDatabase({ closeConnection: true })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    });
}

module.exports = seedDatabase;
