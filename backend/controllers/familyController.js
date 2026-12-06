const User = require("../models/User");
const Patient = require("../models/Patient");
const Appointment = require("../models/Appointment");
const Prescription = require("../models/Prescription");
const PatientCheckIn = require("../models/PatientCheckIn");
const FamilyRelationship = require("../models/FamilyRelationship");
const FamilyContactLog = require("../models/FamilyContactLog");
const CareTask = require("../models/CareTask");
const Notification = require("../models/Notification");
const CareTimelineEvent = require("../models/CareTimelineEvent");
const ApiError = require("../utils/ApiError");
const { sendSuccess } = require("../utils/response");
const { verifyPatientAccess } = require("../middleware/accessControl");
const { createNotification, emitCareTimelineEvent } = require("../services/careCoordinationService");
const { getDailyMedicationTimeline } = require("../services/medicationService");
const { recordAudit } = require("../services/auditService");
const { assertRequired, sanitizeString } = require("../validators/validators");

/**
 * PATIENT: List all family relationships (pending, active, revoked) for consent management.
 */
exports.getMyFamilyRelationships = async (req, res, next) => {
  try {
    const links = await FamilyRelationship.find({ patientId: req.auth.profileId })
      .populate("familyUserId", "name email phone status")
      .sort({ createdAt: -1 })
      .lean();

    return sendSuccess(res, links);
  } catch (err) {
    next(err);
  }
};

/**
 * PATIENT: Grant or invite a family member by email with granular consent permissions.
 */
exports.grantFamilyAccess = async (req, res, next) => {
  try {
    assertRequired(req.body, ["familyEmail", "relationship"]);
    const familyEmail = sanitizeString(req.body.familyEmail, 160).toLowerCase();
    const relationshipLabel = sanitizeString(req.body.relationship, 60);
    const permissions = req.body.permissions || {};
    const isEmergencyContact = Boolean(req.body.isEmergencyContact);

    const familyUser = await User.findOne({ email: familyEmail, role: "FAMILY_MEMBER" });
    if (!familyUser) {
      throw new ApiError(404, "No registered family member account found with that email");
    }

    const patient = await Patient.findById(req.auth.profileId);
    const rel = await FamilyRelationship.findOneAndUpdate(
      { patientId: patient._id, familyUserId: familyUser._id },
      {
        $set: {
          relationship: relationshipLabel,
          consentStatus: "ACTIVE",
          permissions: {
            medicalHistory: Boolean(permissions.medicalHistory),
            prescriptions: permissions.prescriptions !== false,
            medications: permissions.medications !== false,
            appointments: permissions.appointments !== false,
            careUpdates: permissions.careUpdates !== false,
            emergencyContacts: permissions.emergencyContacts !== false
          },
          isEmergencyContact,
          grantedAt: new Date(),
          revokedAt: null,
          revokedReason: ""
        }
      },
      { new: true, upsert: true }
    ).populate("familyUserId", "name email phone");

    await createNotification({
      recipientUserId: familyUser._id,
      patientId: patient._id,
      type: "CONSENT_UPDATED",
      title: "Caregiver Access Granted",
      message: `${patient.name} granted you caregiver access (${relationshipLabel}).`,
      relatedEntityType: "FamilyRelationship",
      relatedEntityId: rel._id.toString()
    });

    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: "PATIENT",
      actorEmail: req.auth.user.email,
      action: "FAMILY_CONSENT_GRANTED",
      resourceType: "FamilyRelationship",
      resourceId: rel._id,
      patientId: patient._id,
      ipAddress: req.ip
    });

    return sendSuccess(res, { relationship: rel }, "Family caregiver access granted", 201);
  } catch (err) {
    next(err);
  }
};

/**
 * PATIENT: Update granular visibility permissions or approve a pending link.
 */
exports.updateFamilyPermissions = async (req, res, next) => {
  try {
    const rel = await FamilyRelationship.findById(req.params.relationshipId);
    if (!rel || rel.patientId.toString() !== req.auth.profileId.toString()) {
      throw new ApiError(404, "Family relationship not found");
    }

    const { consentStatus, permissions, isEmergencyContact } = req.body;
    if (consentStatus === "ACTIVE") {
      rel.consentStatus = "ACTIVE";
      rel.grantedAt = new Date();
      rel.revokedAt = null;
    } else if (consentStatus === "REVOKED") {
      rel.consentStatus = "REVOKED";
      rel.revokedAt = new Date();
    }

    if (permissions && typeof permissions === "object") {
      rel.permissions = {
        ...rel.permissions,
        ...permissions
      };
    }
    if (isEmergencyContact !== undefined) {
      rel.isEmergencyContact = Boolean(isEmergencyContact);
    }

    await rel.save();

    await createNotification({
      recipientUserId: rel.familyUserId,
      patientId: rel.patientId,
      type: "CONSENT_UPDATED",
      title: "Caregiver Permissions Updated",
      message: `${req.auth.user.name} updated your caregiver access permissions.`,
      relatedEntityType: "FamilyRelationship",
      relatedEntityId: rel._id.toString()
    });

    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: "PATIENT",
      actorEmail: req.auth.user.email,
      action: "FAMILY_PERMISSIONS_UPDATED",
      resourceType: "FamilyRelationship",
      resourceId: rel._id,
      patientId: rel.patientId,
      ipAddress: req.ip,
      details: { consentStatus: rel.consentStatus, permissions: rel.permissions }
    });

    return sendSuccess(res, { relationship: rel }, "Consent permissions updated");
  } catch (err) {
    next(err);
  }
};

/**
 * PATIENT: Revoke family caregiver access immediately.
 */
exports.revokeFamilyAccess = async (req, res, next) => {
  try {
    const rel = await FamilyRelationship.findById(req.params.relationshipId);
    if (!rel || rel.patientId.toString() !== req.auth.profileId.toString()) {
      throw new ApiError(404, "Family relationship not found");
    }

    rel.consentStatus = "REVOKED";
    rel.revokedAt = new Date();
    rel.revokedReason = sanitizeString(req.body.reason, 300) || "Revoked by patient";
    await rel.save();

    await createNotification({
      recipientUserId: rel.familyUserId,
      patientId: rel.patientId,
      type: "CONSENT_UPDATED",
      title: "Caregiver Access Revoked",
      message: `Access to ${req.auth.user.name}'s care profile has been revoked.`,
      relatedEntityType: "FamilyRelationship",
      relatedEntityId: rel._id.toString()
    });

    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: "PATIENT",
      actorEmail: req.auth.user.email,
      action: "FAMILY_CONSENT_REVOKED",
      resourceType: "FamilyRelationship",
      resourceId: rel._id,
      patientId: rel.patientId,
      ipAddress: req.ip
    });

    return sendSuccess(res, { relationship: rel }, "Family access revoked");
  } catch (err) {
    next(err);
  }
};

/**
 * FAMILY_MEMBER: List all linked patients and overview for the first active linked patient.
 */
exports.getFamilyOverview = async (req, res, next) => {
  try {
    const links = await FamilyRelationship.find({
      familyUserId: req.auth.userId,
      consentStatus: "ACTIVE"
    })
      .populate({
        path: "patientId",
        select: "name age gender bloodGroup carePriority vitals primaryDoctorId assignedNurseId",
        populate: [
          { path: "primaryDoctorId", select: "name specialty phone" },
          { path: "assignedNurseId", select: "name department shift phone" }
        ]
      })
      .lean();

    const notifications = await Notification.find({ recipientUserId: req.auth.userId })
      .sort({ createdAt: -1 })
      .limit(12)
      .lean();

    const contactLogs = await FamilyContactLog.find({ familyUserId: req.auth.userId })
      .populate("patientId", "name")
      .populate("nurseId", "name phone")
      .sort({ createdAt: -1 })
      .limit(15)
      .lean();

    return sendSuccess(res, {
      linkedPatients: links.filter((l) => l.patientId),
      pendingRequestsCount: contactLogs.filter((c) => c.responseStatus === "AWAITING_RESPONSE").length,
      contactLogs,
      notifications
    });
  } catch (err) {
    next(err);
  }
};

/**
 * FAMILY_MEMBER: Request nurse check-in, appointment assistance, or report concern.
 */
exports.requestNurseAssistance = async (req, res, next) => {
  try {
    assertRequired(req.body, ["patientId", "requestType", "message"]);
    const { patientId, requestType, message } = req.body;
    const { patient } = await verifyPatientAccess(req.auth, patientId, "careUpdates");

    if (!patient.assignedNurseId) {
      throw new ApiError(400, "No care coordinator nurse is assigned to this patient yet");
    }

    const cleanMsg = sanitizeString(message, 1000);
    const titleMap = {
      CHECK_IN: "Family Requested Patient Check-in",
      APPOINTMENT_ASSISTANCE: "Family Requested Appointment Assistance",
      CONCERN: "Family Reported a Care Concern"
    };
    const title = titleMap[requestType] || "Family Assistance Request";

    const task = await CareTask.create({
      patientId: patient._id,
      assignedNurseId: patient.assignedNurseId,
      createdByUserId: req.auth.userId,
      title: `${title}: ${patient.name}`,
      description: `From ${req.auth.user.name}: ${cleanMsg}`,
      taskType: requestType === "CHECK_IN" ? "CHECK_IN" : "FAMILY_CONTACT",
      priority: requestType === "CONCERN" ? "HIGH" : "MEDIUM",
      dueAt: new Date()
    });

    await emitCareTimelineEvent({
      patientId: patient._id,
      eventType: "FAMILY_ASSISTANCE_REQUESTED",
      title,
      description: `${req.auth.user.name}: ${cleanMsg}`,
      initiatingUserId: req.auth.userId,
      initiatingRole: "FAMILY_MEMBER",
      initiatingName: req.auth.user.name,
      visibilityCategory: "FAMILY_CONTACT",
      notifyRoles: ["NURSE"],
      notificationType: "FAMILY_ASSISTANCE_REQUESTED",
      notificationTitle: `${title} (${patient.name})`,
      notificationMessage: `${req.auth.user.name}: ${cleanMsg}`,
      notificationPriority: requestType === "CONCERN" ? "HIGH" : "NORMAL",
      relatedEntityType: "CareTask",
      relatedEntityId: task._id.toString()
    });

    return sendSuccess(res, { task }, "Request sent to assigned nurse", 201);
  } catch (err) {
    next(err);
  }
};

/**
 * FAMILY_MEMBER: Respond to a nurse's FamilyContactLog outreach.
 */
exports.respondToContactLog = async (req, res, next) => {
  try {
    const log = await FamilyContactLog.findById(req.params.logId);
    if (!log || log.familyUserId.toString() !== req.auth.userId.toString()) {
      throw new ApiError(404, "Contact request not found");
    }

    const note = sanitizeString(req.body.responseNote, 1000);
    if (!note) {
      throw new ApiError(400, "Response message is required");
    }

    log.responseStatus = "RESPONDED";
    log.familyResponseNote = note;
    log.respondedAt = new Date();
    await log.save();

    await emitCareTimelineEvent({
      patientId: log.patientId,
      eventType: "FAMILY_RESPONDED_TO_NURSE",
      title: `Family Responded (${req.auth.user.name})`,
      description: note,
      initiatingUserId: req.auth.userId,
      initiatingRole: "FAMILY_MEMBER",
      initiatingName: req.auth.user.name,
      visibilityCategory: "FAMILY_CONTACT",
      notifyRoles: ["NURSE"],
      notificationType: "FAMILY_ASSISTANCE_REQUESTED",
      notificationTitle: `Family Response from ${req.auth.user.name}`,
      notificationMessage: note,
      relatedEntityType: "FamilyContactLog",
      relatedEntityId: log._id.toString()
    });

    return sendSuccess(res, { contactLog: log }, "Response recorded");
  } catch (err) {
    next(err);
  }
};
