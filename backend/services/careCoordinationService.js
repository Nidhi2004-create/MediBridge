const Patient = require("../models/Patient");
const Doctor = require("../models/Doctor");
const Nurse = require("../models/Nurse");
const User = require("../models/User");
const FamilyRelationship = require("../models/FamilyRelationship");
const CareTimelineEvent = require("../models/CareTimelineEvent");
const Notification = require("../models/Notification");
const logger = require("../utils/logger");

let ioInstance = null;

function setIO(io) {
  ioInstance = io;
}

function getIO() {
  return ioInstance;
}

/**
 * Resolves all authorized user accounts in a patient's care circle.
 */
async function getPatientCareCircleUsers(patientId, familyScope = null) {
  const patient = await Patient.findById(patientId).lean();
  if (!patient) return { patient: null, recipients: [] };

  const recipients = [];
  const seenUserIds = new Set();

  const addRecipient = (userId, role, name = "") => {
    if (!userId) return;
    const key = userId.toString();
    if (seenUserIds.has(key)) return;
    seenUserIds.add(key);
    recipients.push({ userId, role, name });
  };

  if (patient.userId) {
    addRecipient(patient.userId, "PATIENT", patient.name);
  }

  if (patient.primaryDoctorId) {
    const doc = await Doctor.findById(patient.primaryDoctorId).lean();
    if (doc && doc.userId) addRecipient(doc.userId, "DOCTOR", doc.name);
  }

  if (patient.assignedNurseId) {
    const nurse = await Nurse.findById(patient.assignedNurseId).lean();
    if (nurse && nurse.userId) addRecipient(nurse.userId, "NURSE", nurse.name);
  }

  const familyRels = await FamilyRelationship.find({
    patientId: patient._id,
    consentStatus: "ACTIVE"
  }).lean();

  for (const rel of familyRels) {
    if (!familyScope || rel.permissions?.[familyScope]) {
      addRecipient(rel.familyUserId, "FAMILY_MEMBER", rel.relationship);
    }
  }

  return { patient, recipients };
}

/**
 * Checks notification preferences and creates deduplicated notifications.
 */
async function createNotification({
  recipientUserId,
  patientId = null,
  type,
  title,
  message,
  priority = "NORMAL",
  relatedEntityType = "",
  relatedEntityId = "",
  deduplicationKey = null
}) {
  if (!recipientUserId) return null;

  try {
    const user = await User.findById(recipientUserId).select("notificationPreferences status").lean();
    if (!user || user.status !== "ACTIVE") return null;

    const prefs = user.notificationPreferences || {};
    if (prefs.inApp === false && priority !== "URGENT") return null;
    if (type === "MEDICATION_REMINDER" && prefs.medicationReminders === false) return null;
    if (type === "MISSED_MEDICATION" && prefs.missedDoseAlerts === false) return null;
    if (type.startsWith("APPOINTMENT_") && prefs.appointmentUpdates === false) return null;
    if (type === "NEW_MESSAGE" && prefs.careMessages === false) return null;

    if (deduplicationKey) {
      const existing = await Notification.findOne({
        recipientUserId,
        deduplicationKey
      }).lean();
      if (existing) {
        return existing;
      }
    }

    const notification = await Notification.create({
      recipientUserId,
      patientId: patientId || undefined,
      type,
      title,
      message,
      priority,
      relatedEntityType,
      relatedEntityId: relatedEntityId ? String(relatedEntityId) : "",
      deduplicationKey: deduplicationKey || undefined
    });

    if (ioInstance) {
      ioInstance.to(`user:${recipientUserId.toString()}`).emit("notification", notification);
    }

    return notification;
  } catch (err) {
    if (err.code === 11000) {
      return null; // Duplicate notification prevented by unique index
    }
    logger.warn("Notification creation error", { error: err.message, type });
    return null;
  }
}

/**
 * Records a unified patient-care timeline event and optionally notifies relevant recipients.
 */
async function emitCareTimelineEvent({
  patientId,
  eventType,
  title,
  description,
  initiatingUserId,
  initiatingRole,
  initiatingName = "",
  visibilityCategory = "CARE_UPDATE",
  metadata = {},
  deduplicationKey = null,
  notifyRoles = [],
  notificationType = null,
  notificationTitle = null,
  notificationMessage = null,
  notificationPriority = "NORMAL",
  familyScope = "careUpdates",
  relatedEntityType = "",
  relatedEntityId = ""
}) {
  if (deduplicationKey) {
    const existingEvent = await CareTimelineEvent.findOne({
      patientId,
      deduplicationKey
    }).lean();
    if (existingEvent) {
      return existingEvent;
    }
  }

  const { recipients } = await getPatientCareCircleUsers(patientId, familyScope);

  const event = await CareTimelineEvent.create({
    patientId,
    eventType,
    title,
    description,
    initiatingUserId,
    initiatingRole,
    initiatingName,
    relevantRecipients: recipients.map((r) => ({ userId: r.userId, role: r.role })),
    visibilityCategory,
    metadata,
    deduplicationKey: deduplicationKey || undefined
  });

  if (notificationType && notifyRoles.length > 0) {
    const targetRecipients = recipients.filter(
      (r) =>
        notifyRoles.includes(r.role) &&
        r.userId.toString() !== initiatingUserId.toString()
    );

    await Promise.all(
      targetRecipients.map((r) =>
        createNotification({
          recipientUserId: r.userId,
          patientId,
          type: notificationType,
          title: notificationTitle || title,
          message: notificationMessage || description,
          priority: notificationPriority,
          relatedEntityType,
          relatedEntityId,
          deduplicationKey: deduplicationKey ? `${deduplicationKey}:${r.userId}` : null
        })
      )
    );
  }

  if (ioInstance) {
    recipients.forEach((r) => {
      ioInstance.to(`user:${r.userId.toString()}`).emit("care_timeline_updated", {
        patientId: patientId.toString(),
        event
      });
    });
  }

  return event;
}

module.exports = {
  setIO,
  getIO,
  getPatientCareCircleUsers,
  createNotification,
  emitCareTimelineEvent
};
