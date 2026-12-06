const Medication = require("../models/Medication");
const MedicationLog = require("../models/MedicationLog");
const ApiError = require("../utils/ApiError");
const { sendSuccess } = require("../utils/response");
const { verifyPatientAccess } = require("../middleware/accessControl");
const {
  getDailyMedicationTimeline,
  calculatePatientAdherence,
  handleMissedDoseEscalation,
  formatDateKey
} = require("../services/medicationService");
const { emitCareTimelineEvent } = require("../services/careCoordinationService");
const { recordAudit } = require("../services/auditService");
const { assertRequired, sanitizeString } = require("../validators/validators");

/**
 * GET /api/v1/medications/patient/:patientId/schedule?date=YYYY-MM-DD
 */
exports.getPatientSchedule = async (req, res, next) => {
  try {
    const { patientId } = req.params;
    await verifyPatientAccess(req.auth, patientId, "medications");

    const timeline = await getDailyMedicationTimeline(patientId, req.query.date || null);
    return sendSuccess(res, timeline);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/medications/:medicationId/log
 * Records a medication dose event (Taken, Missed, Skipped) into immutable MedicationLog.
 * Enforces strict source attribution:
 * - PATIENT -> "Patient confirmed"
 * - FAMILY_MEMBER -> "Family reported" (cannot masquerade as patient confirmed)
 * - NURSE -> "Nurse recorded"
 */
exports.logMedicationDose = async (req, res, next) => {
  try {
    const { medicationId } = req.params;
    assertRequired(req.body, ["status"]);
    const { status, scheduledDate, scheduledTime, notes = "" } = req.body;

    if (!["Taken", "Missed", "Skipped"].includes(status)) {
      throw new ApiError(400, "Status must be Taken, Missed, or Skipped");
    }

    const medication = await Medication.findById(medicationId);
    if (!medication) {
      throw new ApiError(404, "Medication not found");
    }

    if (medication.status === "Discontinued") {
      throw new ApiError(400, "Cannot log dose for a discontinued medication");
    }

    const { patient } = await verifyPatientAccess(req.auth, medication.patientId, "medications");
    if (!["PATIENT", "FAMILY_MEMBER", "NURSE"].includes(req.auth.role)) {
      throw new ApiError(403, "Not permitted to record medication dose logs");
    }

    let actionSource = "PATIENT_CONFIRMED";
    let attributionLabel = "Patient confirmed";

    if (req.auth.role === "FAMILY_MEMBER") {
      actionSource = "FAMILY_REPORTED";
      attributionLabel = "Family reported";
    } else if (req.auth.role === "NURSE") {
      actionSource = "NURSE_RECORDED";
      attributionLabel = "Nurse recorded";
    }

    const targetDate = scheduledDate || formatDateKey(new Date());
    const targetTime = scheduledTime || medication.scheduleTimes?.[0] || "08:00";

    const log = await MedicationLog.create({
      medicationId: medication._id,
      patientId: patient._id,
      prescriptionId: medication.prescriptionId,
      scheduledDate: targetDate,
      scheduledTime: targetTime,
      status,
      actionSource,
      attributionLabel,
      recordedByUserId: req.auth.userId,
      recordedByRole: req.auth.role,
      notes: sanitizeString(notes, 500),
      recordedAt: new Date()
    });

    if (status === "Missed") {
      await handleMissedDoseEscalation({
        patient,
        medication,
        scheduledDate: targetDate,
        scheduledTime: targetTime,
        initiatingUserId: req.auth.userId,
        initiatingRole: req.auth.role,
        initiatingName: req.auth.user.name,
        notes: log.notes
      });
    } else {
      await emitCareTimelineEvent({
        patientId: patient._id,
        eventType: status === "Taken" ? "MEDICATION_TAKEN" : "MEDICATION_SKIPPED",
        title: `${medication.name} marked ${status}`,
        description: `${attributionLabel} (${req.auth.user.name}) for ${targetTime} on ${targetDate}.${log.notes ? ` Note: ${log.notes}` : ""}`,
        initiatingUserId: req.auth.userId,
        initiatingRole: req.auth.role,
        initiatingName: req.auth.user.name,
        visibilityCategory: "MEDICATION",
        metadata: {
          medicationId: medication._id,
          logId: log._id,
          attributionLabel
        }
      });
    }

    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: req.auth.role,
      actorEmail: req.auth.user.email,
      action: `MEDICATION_${status.toUpperCase()}`,
      resourceType: "MedicationLog",
      resourceId: log._id,
      patientId: patient._id,
      ipAddress: req.ip,
      details: { attributionLabel, scheduledDate: targetDate, scheduledTime: targetTime }
    });

    const adherence = await calculatePatientAdherence(patient._id, 14);
    return sendSuccess(res, { log, adherence }, `Dose recorded as ${status} (${attributionLabel})`, 201);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/medications/patient/:patientId/history
 * Returns immutable medication status change history.
 */
exports.getMedicationHistory = async (req, res, next) => {
  try {
    const { patientId } = req.params;
    await verifyPatientAccess(req.auth, patientId, "medications");

    const logs = await MedicationLog.find({ patientId })
      .populate("medicationId", "name dosage frequency")
      .populate("recordedByUserId", "name role")
      .sort({ recordedAt: -1 })
      .limit(100)
      .lean();

    const adherence = await calculatePatientAdherence(patientId, 14);
    return sendSuccess(res, { logs, adherence });
  } catch (err) {
    next(err);
  }
};
