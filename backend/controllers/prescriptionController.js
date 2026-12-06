const Prescription = require("../models/Prescription");
const MedicalRecord = require("../models/MedicalRecord");
const CareTask = require("../models/CareTask");
const Patient = require("../models/Patient");
const ApiError = require("../utils/ApiError");
const { sendSuccess } = require("../utils/response");
const { verifyPatientAccess } = require("../middleware/accessControl");
const { syncMedicationsFromPrescription } = require("../services/medicationService");
const { emitCareTimelineEvent } = require("../services/careCoordinationService");
const { recordAudit } = require("../services/auditService");
const { assertRequired, sanitizeString } = require("../validators/validators");

/**
 * POST /api/v1/prescriptions
 * DOCTOR-ONLY: Create a structured digital prescription, sync Medication schedule,
 * notify patient & assigned nurse, and create nurse care-schedule task.
 */
exports.createPrescription = async (req, res, next) => {
  try {
    if (req.auth.role !== "DOCTOR") {
      throw new ApiError(403, "Only authorized doctors can create clinical prescriptions");
    }

    assertRequired(req.body, ["patientId", "diagnosis"]);
    const {
      patientId,
      appointmentId,
      diagnosis,
      medications,
      prescriptionDate,
      followUpDate,
      notes = ""
    } = req.body;

    if (!Array.isArray(medications) || medications.length === 0) {
      throw new ApiError(400, "At least one medication must be included in the prescription");
    }

    const { patient } = await verifyPatientAccess(req.auth, patientId);

    const validatedMeds = medications.map((m, idx) => {
      if (!m.name || !m.dosage || !m.frequency) {
        throw new ApiError(
          400,
          `Medication #${idx + 1} must include name, dosage, and frequency`
        );
      }
      const durationDays = Number(m.durationDays) || parseInt(String(m.duration || "30"), 10) || 30;
      return {
        name: sanitizeString(m.name, 140),
        dosage: sanitizeString(m.dosage, 80),
        frequency: sanitizeString(m.frequency, 80),
        scheduleTimes: Array.isArray(m.scheduleTimes) && m.scheduleTimes.length > 0 ? m.scheduleTimes : undefined,
        timing: sanitizeString(m.timing, 100) || "After meals",
        durationDays,
        duration: m.duration ? sanitizeString(m.duration, 40) : `${durationDays} days`,
        instructions: sanitizeString(m.instructions, 300) || "Take as prescribed with water"
      };
    });

    const prescription = await Prescription.create({
      patientId: patient._id,
      patientName: patient.name,
      doctorId: req.auth.profileId,
      doctorName: req.auth.user.name,
      appointmentId: appointmentId || undefined,
      prescriptionDate: prescriptionDate ? new Date(prescriptionDate) : new Date(),
      followUpDate: followUpDate ? new Date(followUpDate) : undefined,
      diagnosis: sanitizeString(diagnosis, 300),
      medications: validatedMeds,
      notes: sanitizeString(notes, 1500),
      status: "Active",
      sourceType: "DIGITAL_DOCTOR"
    });

    // Generate active Medication schedule items in MongoDB
    const createdMeds = await syncMedicationsFromPrescription(prescription, patient.assignedNurseId);

    // If patient has an assigned nurse, create a care-schedule setup task
    if (patient.assignedNurseId) {
      await CareTask.create({
        patientId: patient._id,
        assignedNurseId: patient.assignedNurseId,
        createdByUserId: req.auth.userId,
        title: `Create Care Schedule: ${prescription.diagnosis}`,
        description: `Dr. ${req.auth.user.name} issued a prescription (${validatedMeds.map((m) => m.name).join(", ")}). Review schedule & instruct patient.`,
        taskType: "PRESCRIPTION_SCHEDULE_SETUP",
        priority: "HIGH",
        dueAt: new Date(Date.now() + 2 * 60 * 60 * 1000)
      });
    }

    await emitCareTimelineEvent({
      patientId: patient._id,
      eventType: "PRESCRIPTION_CREATED",
      title: `Digital Prescription Created: ${prescription.diagnosis}`,
      description: `${req.auth.user.name} prescribed ${validatedMeds.map((m) => `${m.name} (${m.dosage})`).join(", ")}.`,
      initiatingUserId: req.auth.userId,
      initiatingRole: "DOCTOR",
      initiatingName: req.auth.user.name,
      visibilityCategory: "CLINICAL",
      metadata: { prescriptionId: prescription._id, medicationCount: createdMeds.length },
      deduplicationKey: `rx-created:${prescription._id}`,
      notifyRoles: ["PATIENT", "NURSE", "FAMILY_MEMBER"],
      notificationType: "PRESCRIPTION_CREATED",
      notificationTitle: "New Digital Prescription Issued",
      notificationMessage: `${req.auth.user.name} created a prescription for ${prescription.diagnosis} (${validatedMeds.length} medicine(s)).`,
      notificationPriority: "HIGH",
      familyScope: "prescriptions",
      relatedEntityType: "Prescription",
      relatedEntityId: prescription._id.toString()
    });

    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: "DOCTOR",
      actorEmail: req.auth.user.email,
      action: "PRESCRIPTION_CREATED",
      resourceType: "Prescription",
      resourceId: prescription._id,
      patientId: patient._id,
      ipAddress: req.ip
    });

    return sendSuccess(
      res,
      { prescription, medications: createdMeds },
      "Prescription finalized and medication schedule synced",
      201
    );
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/prescriptions/patient/:patientId
 */
exports.getPatientPrescriptions = async (req, res, next) => {
  try {
    const { patientId } = req.params;
    await verifyPatientAccess(req.auth, patientId, "prescriptions");

    const prescriptions = await Prescription.find({ patientId })
      .populate("doctorId", "name specialty qualification registrationNumber phone address")
      .sort({ prescriptionDate: -1, createdAt: -1 })
      .lean();

    return sendSuccess(res, prescriptions);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/prescriptions/:id
 * Single prescription detail (for printable view or verification).
 */
exports.getPrescriptionById = async (req, res, next) => {
  try {
    const prescription = await Prescription.findById(req.params.id)
      .populate("doctorId", "name specialty qualification registrationNumber phone address")
      .populate("patientId", "name age gender bloodGroup phone address")
      .lean();

    if (!prescription) {
      throw new ApiError(404, "Prescription not found");
    }

    await verifyPatientAccess(req.auth, prescription.patientId._id, "prescriptions");
    return sendSuccess(res, { prescription });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/prescriptions/upload
 * Upload a scanned prescription document securely as a MedicalRecord (no fake medication hallucination).
 */
exports.uploadPrescriptionImage = async (req, res, next) => {
  try {
    if (!req.file) {
      throw new ApiError(400, "Please attach a prescription file (PDF, JPEG, or PNG)");
    }

    const targetPatientId =
      req.auth.role === "PATIENT" ? req.auth.profileId : req.body.patientId;
    const { patient } = await verifyPatientAccess(req.auth, targetPatientId, "prescriptions");

    const title = sanitizeString(req.body.title, 180) || "Uploaded Prescription Document";
    const description = sanitizeString(req.body.notes || req.body.description, 500);

    const record = await MedicalRecord.create({
      patientId: patient._id,
      uploadedByUserId: req.auth.userId,
      uploadedByRole: req.auth.role,
      category: "PRESCRIPTION_UPLOAD",
      title,
      description,
      recordDate: req.body.recordDate ? new Date(req.body.recordDate) : new Date(),
      storedFilename: req.file.filename,
      originalFilename: req.file.originalname,
      mimeType: req.file.mimetype,
      fileSizeBytes: req.file.size,
      visibility: "CARE_TEAM"
    });

    await emitCareTimelineEvent({
      patientId: patient._id,
      eventType: "PRESCRIPTION_UPLOADED",
      title: `Prescription Document Uploaded: ${title}`,
      description: `${req.auth.user.name} uploaded "${req.file.originalname}" for care-team review.`,
      initiatingUserId: req.auth.userId,
      initiatingRole: req.auth.role,
      initiatingName: req.auth.user.name,
      visibilityCategory: "CLINICAL",
      notifyRoles: req.auth.role === "PATIENT" ? ["DOCTOR", "NURSE"] : ["PATIENT"],
      notificationType: "DOCTOR_UPDATE",
      notificationTitle: "Prescription Document Uploaded",
      notificationMessage: `${req.auth.user.name} uploaded a prescription document (${req.file.originalname}).`,
      relatedEntityType: "MedicalRecord",
      relatedEntityId: record._id.toString()
    });

    return sendSuccess(res, { record }, "Prescription document uploaded securely", 201);
  } catch (err) {
    next(err);
  }
};
