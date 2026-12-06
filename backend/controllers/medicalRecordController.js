const path = require("path");
const fs = require("fs");
const MedicalRecord = require("../models/MedicalRecord");
const ApiError = require("../utils/ApiError");
const { sendSuccess } = require("../utils/response");
const { verifyPatientAccess } = require("../middleware/accessControl");
const { privateUploadsDir } = require("../middleware/uploadMiddleware");
const { emitCareTimelineEvent } = require("../services/careCoordinationService");
const { recordAudit } = require("../services/auditService");
const { assertRequired, sanitizeString } = require("../validators/validators");

/**
 * POST /api/v1/medical-records
 * Authenticated upload of lab reports, medical certificates, consultation records, or prescription scans.
 */
exports.uploadMedicalRecord = async (req, res, next) => {
  try {
    assertRequired(req.body, ["category", "title"]);
    const targetPatientId =
      req.auth.role === "PATIENT" ? req.auth.profileId : req.body.patientId;

    const { patient } = await verifyPatientAccess(req.auth, targetPatientId, "medicalHistory");

    if (!["PATIENT", "DOCTOR", "NURSE"].includes(req.auth.role)) {
      throw new ApiError(403, "Only patient, doctor, or nurse may upload medical records");
    }

    const record = await MedicalRecord.create({
      patientId: patient._id,
      uploadedByUserId: req.auth.userId,
      uploadedByRole: req.auth.role,
      category: req.body.category,
      title: sanitizeString(req.body.title, 200),
      description: sanitizeString(req.body.description, 1000),
      recordDate: req.body.recordDate ? new Date(req.body.recordDate) : new Date(),
      storedFilename: req.file ? req.file.filename : "",
      originalFilename: req.file ? req.file.originalname : "",
      mimeType: req.file ? req.file.mimetype : "",
      fileSizeBytes: req.file ? req.file.size : 0,
      visibility: req.body.visibility || "CARE_TEAM",
      clinicalNotes: sanitizeString(req.body.clinicalNotes, 1000),
      verifiedByDoctorId: req.auth.role === "DOCTOR" ? req.auth.profileId : undefined
    });

    await emitCareTimelineEvent({
      patientId: patient._id,
      eventType: "MEDICAL_RECORD_UPLOADED",
      title: `Medical Record Added: ${record.title}`,
      description: `${req.auth.user.name} (${req.auth.role}) uploaded ${record.category.replace(/_/g, " ")}.`,
      initiatingUserId: req.auth.userId,
      initiatingRole: req.auth.role,
      initiatingName: req.auth.user.name,
      visibilityCategory: "CLINICAL",
      notifyRoles: req.auth.role === "PATIENT" ? ["DOCTOR", "NURSE"] : ["PATIENT"],
      notificationType: "DOCTOR_UPDATE",
      notificationTitle: "New Medical Record Uploaded",
      notificationMessage: `${req.auth.user.name} added "${record.title}".`,
      familyScope: "medicalHistory",
      relatedEntityType: "MedicalRecord",
      relatedEntityId: record._id.toString()
    });

    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: req.auth.role,
      actorEmail: req.auth.user.email,
      action: "MEDICAL_RECORD_UPLOADED",
      resourceType: "MedicalRecord",
      resourceId: record._id,
      patientId: patient._id,
      ipAddress: req.ip
    });

    return sendSuccess(res, { record }, "Medical record saved securely", 201);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/medical-records/patient/:patientId
 */
exports.getPatientMedicalRecords = async (req, res, next) => {
  try {
    const { patientId } = req.params;
    await verifyPatientAccess(req.auth, patientId, "medicalHistory");

    const filter = { patientId };
    if (req.query.category) {
      filter.category = req.query.category;
    }

    const records = await MedicalRecord.find(filter)
      .populate("uploadedByUserId", "name role")
      .sort({ recordDate: -1, createdAt: -1 })
      .lean();

    const scoped =
      req.auth.role === "DOCTOR" || req.auth.role === "PATIENT"
        ? records
        : records.filter((r) => r.visibility !== "DOCTOR_ONLY");

    return sendSuccess(res, scoped);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/medical-records/:recordId/file
 * Authenticated & authorized file download (never exposed via public URL).
 */
exports.downloadMedicalRecordFile = async (req, res, next) => {
  try {
    const record = await MedicalRecord.findById(req.params.recordId);
    if (!record) {
      throw new ApiError(404, "Medical record not found");
    }

    await verifyPatientAccess(req.auth, record.patientId, "medicalHistory");
    if (
      record.visibility === "DOCTOR_ONLY" &&
      !["DOCTOR", "PATIENT"].includes(req.auth.role)
    ) {
      throw new ApiError(403, "This document is restricted to doctor and patient");
    }

    if (!record.storedFilename) {
      throw new ApiError(404, "No file attachment associated with this record");
    }

    const safeName = path.basename(record.storedFilename);
    const fullPath = path.join(privateUploadsDir, safeName);
    if (!fs.existsSync(fullPath)) {
      throw new ApiError(404, "File not found on storage");
    }

    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: req.auth.role,
      actorEmail: req.auth.user.email,
      action: "MEDICAL_RECORD_DOWNLOADED",
      resourceType: "MedicalRecord",
      resourceId: record._id,
      patientId: record.patientId,
      ipAddress: req.ip
    });

    res.setHeader("Content-Type", record.mimeType || "application/octet-stream");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${record.originalFilename || safeName}"`
    );
    return res.sendFile(fullPath);
  } catch (err) {
    next(err);
  }
};
