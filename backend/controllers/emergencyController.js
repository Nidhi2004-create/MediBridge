const EmergencyRequest = require("../models/EmergencyRequest");
const Patient = require("../models/Patient");
const FamilyRelationship = require("../models/FamilyRelationship");
const CareTask = require("../models/CareTask");
const ApiError = require("../utils/ApiError");
const { sendSuccess } = require("../utils/response");
const { verifyPatientAccess } = require("../middleware/accessControl");
const { emitCareTimelineEvent, getIO } = require("../services/careCoordinationService");
const { recordAudit } = require("../services/auditService");
const { assertRequired, sanitizeString } = require("../validators/validators");

/**
 * POST /api/v1/emergencies
 * Patient (or authorized Family Member) triggers a high-priority Emergency Assistance Request.
 */
exports.createEmergencyRequest = async (req, res, next) => {
  try {
    assertRequired(req.body, ["reason"]);
    const targetPatientId =
      req.auth.role === "PATIENT" ? req.auth.profileId : req.body.patientId;

    const { patient } = await verifyPatientAccess(req.auth, targetPatientId, "emergencyContacts");
    if (!["PATIENT", "FAMILY_MEMBER"].includes(req.auth.role)) {
      throw new ApiError(403, "Only patient or authorized family member may trigger emergency help");
    }

    const severity = req.body.severity === "CRITICAL" ? "CRITICAL" : "HIGH";
    const reason = sanitizeString(req.body.reason, 400);
    const symptoms = sanitizeString(req.body.symptoms, 600);
    const locationNote = sanitizeString(req.body.locationNote, 300) || patient.address || "";

    // Gather consented emergency contacts (in-app notifications recorded)
    const consentedContacts = await FamilyRelationship.find({
      patientId: patient._id,
      consentStatus: "ACTIVE",
      "permissions.emergencyContacts": true
    })
      .populate("familyUserId", "name email phone")
      .lean();

    const notifiedContacts = consentedContacts
      .filter((c) => c.familyUserId)
      .map((c) => ({
        name: c.familyUserId.name,
        relationship: c.relationship,
        channel: "IN_APP_NOTIFICATION",
        notifiedAt: new Date()
      }));

    const emergency = await EmergencyRequest.create({
      patientId: patient._id,
      requestedByUserId: req.auth.userId,
      requestedByRole: req.auth.role,
      severity,
      reason,
      symptoms,
      locationNote,
      status: "Requested",
      notifiedEmergencyContacts: notifiedContacts,
      actionHistory: [
        {
          status: "Requested",
          actorUserId: req.auth.userId,
          actorRole: req.auth.role,
          actorName: req.auth.user.name,
          note: `Emergency assistance requested: ${reason}`,
          timestamp: new Date()
        }
      ]
    });

    if (patient.assignedNurseId) {
      await CareTask.create({
        patientId: patient._id,
        assignedNurseId: patient.assignedNurseId,
        createdByUserId: req.auth.userId,
        title: `URGENT Emergency Assistance: ${patient.name}`,
        description: `${reason}${symptoms ? ` | Symptoms: ${symptoms}` : ""}`,
        taskType: "DOCTOR_ESCALATION",
        priority: "URGENT",
        dueAt: new Date()
      });
    }

    await emitCareTimelineEvent({
      patientId: patient._id,
      eventType: "EMERGENCY_REQUESTED",
      title: `Emergency Assistance Requested (${severity})`,
      description: `${reason}${symptoms ? ` | Symptoms: ${symptoms}` : ""}`,
      initiatingUserId: req.auth.userId,
      initiatingRole: req.auth.role,
      initiatingName: req.auth.user.name,
      visibilityCategory: "EMERGENCY",
      metadata: { emergencyId: emergency._id, severity },
      deduplicationKey: `emergency:${emergency._id}`,
      notifyRoles: ["NURSE", "DOCTOR", "FAMILY_MEMBER"],
      notificationType: "EMERGENCY_ASSISTANCE",
      notificationTitle: `URGENT: Emergency Help Requested by ${patient.name}`,
      notificationMessage: `${reason}. Please acknowledge and follow up immediately.`,
      notificationPriority: "URGENT",
      familyScope: "emergencyContacts",
      relatedEntityType: "EmergencyRequest",
      relatedEntityId: emergency._id.toString()
    });

    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: req.auth.role,
      actorEmail: req.auth.user.email,
      action: "EMERGENCY_REQUEST_CREATED",
      resourceType: "EmergencyRequest",
      resourceId: emergency._id,
      patientId: patient._id,
      ipAddress: req.ip
    });

    return sendSuccess(
      res,
      {
        emergency,
        disclaimer:
          "MediBridge notifies your assigned care team and emergency contacts. For immediate life-threatening emergencies, call local emergency services (108 / 112) right away."
      },
      "Emergency assistance request created and care team notified",
      201
    );
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/emergencies
 * Scoped list of emergency requests for the authenticated user.
 */
exports.getMyEmergencies = async (req, res, next) => {
  try {
    const { role, profileId, userId } = req.auth;
    let query = {};

    if (role === "PATIENT") {
      query = { patientId: profileId };
    } else if (role === "NURSE") {
      const patients = await Patient.find({ assignedNurseId: profileId }).select("_id").lean();
      query = { patientId: { $in: patients.map((p) => p._id) } };
    } else if (role === "DOCTOR") {
      const patients = await Patient.find({
        $or: [{ primaryDoctorId: profileId }, { authorizedDoctorIds: profileId }]
      })
        .select("_id")
        .lean();
      query = { patientId: { $in: patients.map((p) => p._id) } };
    } else if (role === "FAMILY_MEMBER") {
      const rels = await FamilyRelationship.find({
        familyUserId: userId,
        consentStatus: "ACTIVE",
        "permissions.emergencyContacts": true
      })
        .select("patientId")
        .lean();
      query = { patientId: { $in: rels.map((r) => r.patientId) } };
    } else {
      throw new ApiError(403, "Not permitted to access patient emergency records");
    }

    const emergencies = await EmergencyRequest.find(query)
      .populate("patientId", "name phone address bloodGroup carePriority")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return sendSuccess(res, emergencies);
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/emergencies/:id/status
 * Nurse or Doctor acknowledges, logs contact attempt, escalates, or resolves an emergency request.
 */
exports.updateEmergencyStatus = async (req, res, next) => {
  try {
    const emergency = await EmergencyRequest.findById(req.params.id);
    if (!emergency) {
      throw new ApiError(404, "Emergency request not found");
    }

    const { patient } = await verifyPatientAccess(req.auth, emergency.patientId);
    if (!["NURSE", "DOCTOR"].includes(req.auth.role)) {
      throw new ApiError(403, "Only the assigned nurse or doctor can update emergency status");
    }

    const { status, note = "" } = req.body;
    const validStatuses = ["Acknowledged", "Contact Attempted", "Escalated", "Resolved"];
    if (!validStatuses.includes(status)) {
      throw new ApiError(400, `Status must be one of: ${validStatuses.join(", ")}`);
    }

    emergency.status = status;
    if (status === "Acknowledged" && !emergency.acknowledgedAt) {
      emergency.acknowledgedByUserId = req.auth.userId;
      emergency.acknowledgedAt = new Date();
    }
    if (status === "Resolved") {
      emergency.resolvedAt = new Date();
      emergency.resolutionNotes = sanitizeString(note, 1000);
    }

    emergency.actionHistory.push({
      status,
      actorUserId: req.auth.userId,
      actorRole: req.auth.role,
      actorName: req.auth.user.name,
      note: sanitizeString(note, 500) || `Status updated to ${status}`,
      timestamp: new Date()
    });

    await emergency.save();

    await emitCareTimelineEvent({
      patientId: patient._id,
      eventType: "EMERGENCY_STATUS_UPDATED",
      title: `Emergency Request ${status}`,
      description: `${req.auth.user.name} (${req.auth.role}) marked emergency request as ${status}.${note ? ` Note: ${note}` : ""}`,
      initiatingUserId: req.auth.userId,
      initiatingRole: req.auth.role,
      initiatingName: req.auth.user.name,
      visibilityCategory: "EMERGENCY",
      notifyRoles: ["PATIENT", "DOCTOR", "NURSE", "FAMILY_MEMBER"],
      notificationType: "EMERGENCY_ASSISTANCE",
      notificationTitle: `Emergency Status: ${status}`,
      notificationMessage: `${req.auth.user.name} updated ${patient.name}'s emergency request to ${status}.`,
      notificationPriority: status === "Resolved" ? "NORMAL" : "HIGH",
      familyScope: "emergencyContacts",
      relatedEntityType: "EmergencyRequest",
      relatedEntityId: emergency._id.toString()
    });

    const io = getIO();
    if (io) {
      io.to(`user:${emergency.requestedByUserId}`).emit("emergency_updated", emergency);
    }

    return sendSuccess(res, { emergency }, `Emergency status updated to ${status}`);
  } catch (err) {
    next(err);
  }
};
