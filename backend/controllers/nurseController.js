const Patient = require("../models/Patient");
const Nurse = require("../models/Nurse");
const Doctor = require("../models/Doctor");
const CarePlan = require("../models/CarePlan");
const CareTask = require("../models/CareTask");
const PatientCheckIn = require("../models/PatientCheckIn");
const FamilyRelationship = require("../models/FamilyRelationship");
const FamilyContactLog = require("../models/FamilyContactLog");
const Notification = require("../models/Notification");
const CareTimelineEvent = require("../models/CareTimelineEvent");
const EmergencyRequest = require("../models/EmergencyRequest");
const ApiError = require("../utils/ApiError");
const { sendSuccess } = require("../utils/response");
const { verifyPatientAccess } = require("../middleware/accessControl");
const { emitCareTimelineEvent, createNotification } = require("../services/careCoordinationService");
const { calculatePatientAdherence, getDailyMedicationTimeline } = require("../services/medicationService");
const { recordAudit } = require("../services/auditService");
const { assertRequired, sanitizeString } = require("../validators/validators");

/**
 * GET /api/v1/nurse/overview
 * Nurse / Care Coordinator Dashboard Overview.
 */
exports.getNurseOverview = async (req, res, next) => {
  try {
    const nurseId = req.auth.profileId;
    if (!nurseId) {
      throw new ApiError(404, "Nurse profile not found");
    }

    const nurse = await Nurse.findById(nurseId).lean();
    const assignedPatients = await Patient.find({ assignedNurseId: nurseId })
      .populate("primaryDoctorId", "name specialty phone")
      .sort({ carePriority: -1, name: 1 })
      .lean();

    const patientIds = assignedPatients.map((p) => p._id);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const [
      pendingTasks,
      missedDoseAlerts,
      todayCheckInsTasks,
      recentUpdates,
      openEmergencies,
      notifications
    ] = await Promise.all([
      CareTask.find({ assignedNurseId: nurseId, status: { $in: ["PENDING", "IN_PROGRESS"] } })
        .populate("patientId", "name carePriority phone")
        .sort({ priority: -1, dueAt: 1 })
        .lean(),
      CareTask.find({
        assignedNurseId: nurseId,
        taskType: "MISSED_DOSE_FOLLOWUP",
        status: { $in: ["PENDING", "IN_PROGRESS"] }
      })
        .populate("patientId", "name phone carePriority")
        .sort({ createdAt: -1 })
        .lean(),
      CareTask.find({
        assignedNurseId: nurseId,
        taskType: "CHECK_IN",
        dueAt: { $gte: todayStart, $lte: todayEnd }
      })
        .populate("patientId", "name phone")
        .lean(),
      CareTimelineEvent.find({ patientId: { $in: patientIds } })
        .populate("patientId", "name carePriority")
        .sort({ createdAt: -1 })
        .limit(15)
        .lean(),
      EmergencyRequest.find({
        patientId: { $in: patientIds },
        status: { $ne: "Resolved" }
      })
        .populate("patientId", "name phone address")
        .sort({ createdAt: -1 })
        .lean(),
      Notification.find({ recipientUserId: req.auth.userId }).sort({ createdAt: -1 }).limit(12).lean()
    ]);

    const enrichedPatients = await Promise.all(
      assignedPatients.map(async (p) => {
        const [adherence, lastCheckIn] = await Promise.all([
          calculatePatientAdherence(p._id, 14),
          PatientCheckIn.findOne({ patientId: p._id }).sort({ checkInDate: -1 }).lean()
        ]);
        const requiresFollowUp =
          ["HIGH", "CRITICAL"].includes(p.carePriority) ||
          missedDoseAlerts.some((t) => t.patientId?._id?.toString() === p._id.toString()) ||
          (lastCheckIn && lastCheckIn.followUpRequired);

        return {
          ...p,
          adherence,
          lastCheckIn,
          requiresFollowUp
        };
      })
    );

    const unresolvedConcerns = await PatientCheckIn.find({
      patientId: { $in: patientIds },
      patientStatus: { $in: ["NEEDS_ATTENTION", "CRITICAL"] }
    })
      .populate("patientId", "name carePriority")
      .sort({ checkInDate: -1 })
      .limit(10)
      .lean();

    return sendSuccess(res, {
      nurse,
      stats: {
        totalAssignedPatients: assignedPatients.length,
        patientsRequiringFollowUp: enrichedPatients.filter((p) => p.requiresFollowUp).length,
        missedMedicationAlerts: missedDoseAlerts.length,
        todayScheduledCheckIns: todayCheckInsTasks.length,
        pendingCareTasks: pendingTasks.length,
        unresolvedConcerns: unresolvedConcerns.length,
        activeEmergencies: openEmergencies.length
      },
      patients: enrichedPatients,
      pendingTasks,
      missedDoseAlerts,
      unresolvedConcerns,
      openEmergencies,
      recentUpdates,
      notifications
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/nurse/patients/:patientId/workspace
 * Full nurse patient-care workspace (med schedule, care plans, tasks, check-ins, family contacts, contact logs, timeline).
 */
exports.getPatientWorkspace = async (req, res, next) => {
  try {
    const { patientId } = req.params;
    await verifyPatientAccess(req.auth, patientId);

    const [
      patient,
      medTimeline,
      carePlans,
      tasks,
      checkIns,
      familyContacts,
      contactLogs,
      timeline
    ] = await Promise.all([
      Patient.findById(patientId)
        .populate("primaryDoctorId", "name specialty phone")
        .populate("assignedNurseId", "name department phone")
        .lean(),
      getDailyMedicationTimeline(patientId),
      CarePlan.find({ patientId }).populate("doctorId", "name specialty").sort({ createdAt: -1 }).lean(),
      CareTask.find({ patientId }).sort({ status: 1, dueAt: 1 }).lean(),
      PatientCheckIn.find({ patientId }).populate("nurseId", "name").sort({ checkInDate: -1 }).lean(),
      FamilyRelationship.find({ patientId, consentStatus: "ACTIVE" })
        .populate("familyUserId", "name email phone")
        .lean(),
      FamilyContactLog.find({ patientId })
        .populate("familyUserId", "name email phone")
        .populate("escalatedToDoctorId", "name specialty")
        .sort({ createdAt: -1 })
        .lean(),
      CareTimelineEvent.find({ patientId }).sort({ createdAt: -1 }).limit(30).lean()
    ]);

    return sendSuccess(res, {
      patient,
      medications: medTimeline.items,
      adherence: medTimeline.adherence,
      carePlans,
      tasks,
      checkIns,
      familyContacts,
      contactLogs,
      timeline
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/nurse/care-plans
 * Nurse creates a care schedule / plan based on a Doctor's prescription (never alters prescription itself).
 */
exports.createCarePlan = async (req, res, next) => {
  try {
    assertRequired(req.body, ["patientId", "title"]);
    const { patientId, prescriptionId, title, goals = [], monitoringFrequency, instructions } = req.body;
    const { patient } = await verifyPatientAccess(req.auth, patientId);

    const plan = await CarePlan.create({
      patientId: patient._id,
      doctorId: patient.primaryDoctorId,
      nurseId: req.auth.profileId,
      prescriptionId: prescriptionId || undefined,
      title: sanitizeString(title, 200),
      goals: Array.isArray(goals) ? goals.map((g) => sanitizeString(g, 200)).filter(Boolean) : [],
      monitoringFrequency: sanitizeString(monitoringFrequency, 200) || "Daily check-in & adherence monitoring",
      instructions: sanitizeString(instructions, 1000),
      status: "ACTIVE"
    });

    await emitCareTimelineEvent({
      patientId: patient._id,
      eventType: "CARE_PLAN_CREATED",
      title: `Care Schedule Created: ${plan.title}`,
      description: `Nurse ${req.auth.user.name} set up care schedule (${plan.monitoringFrequency}).`,
      initiatingUserId: req.auth.userId,
      initiatingRole: "NURSE",
      initiatingName: req.auth.user.name,
      visibilityCategory: "CARE_UPDATE",
      notifyRoles: ["PATIENT", "DOCTOR"],
      notificationType: "DOCTOR_UPDATE",
      notificationTitle: `Care Plan Set Up: ${patient.name}`,
      notificationMessage: `Nurse ${req.auth.user.name} created care schedule "${plan.title}".`,
      familyScope: "careUpdates"
    });

    return sendSuccess(res, { carePlan: plan }, "Care schedule created", 201);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/nurse/tasks
 */
exports.createCareTask = async (req, res, next) => {
  try {
    assertRequired(req.body, ["patientId", "title"]);
    const { patientId, title, description, taskType = "CHECK_IN", priority = "MEDIUM", dueAt } = req.body;
    const { patient } = await verifyPatientAccess(req.auth, patientId);

    const task = await CareTask.create({
      patientId: patient._id,
      assignedNurseId: req.auth.profileId,
      createdByUserId: req.auth.userId,
      title: sanitizeString(title, 200),
      description: sanitizeString(description, 1000),
      taskType,
      priority,
      status: "PENDING",
      dueAt: dueAt ? new Date(dueAt) : new Date()
    });

    if (taskType === "CHECK_IN") {
      await emitCareTimelineEvent({
        patientId: patient._id,
        eventType: "NURSE_CHECKIN_SCHEDULED",
        title: `Check-in Scheduled: ${task.title}`,
        description: `Nurse ${req.auth.user.name} scheduled a check-in for ${new Date(task.dueAt).toLocaleString()}.`,
        initiatingUserId: req.auth.userId,
        initiatingRole: "NURSE",
        initiatingName: req.auth.user.name,
        visibilityCategory: "CARE_UPDATE",
        notifyRoles: ["PATIENT"],
        notificationType: "NURSE_CHECKIN_SCHEDULED",
        notificationTitle: "Nurse Check-in Scheduled",
        notificationMessage: `Nurse ${req.auth.user.name} scheduled "${task.title}".`,
        relatedEntityType: "CareTask",
        relatedEntityId: task._id.toString()
      });
    }

    return sendSuccess(res, { task }, "Care task created", 201);
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/nurse/tasks/:taskId
 */
exports.updateCareTask = async (req, res, next) => {
  try {
    const task = await CareTask.findById(req.params.taskId);
    if (!task) {
      throw new ApiError(404, "Care task not found");
    }
    if (task.assignedNurseId.toString() !== req.auth.profileId.toString()) {
      throw new ApiError(403, "You can only update tasks assigned to you");
    }

    const { status, completionNotes } = req.body;
    if (status) {
      task.status = status;
      if (status === "COMPLETED") {
        task.completedAt = new Date();
      }
    }
    if (completionNotes !== undefined) {
      task.completionNotes = sanitizeString(completionNotes, 1000);
    }
    await task.save();

    if (task.status === "COMPLETED") {
      await emitCareTimelineEvent({
        patientId: task.patientId,
        eventType: "CARE_TASK_COMPLETED",
        title: `Care Task Completed: ${task.title}`,
        description: task.completionNotes || `Completed by Nurse ${req.auth.user.name}`,
        initiatingUserId: req.auth.userId,
        initiatingRole: "NURSE",
        initiatingName: req.auth.user.name,
        visibilityCategory: "CARE_UPDATE"
      });
    }

    return sendSuccess(res, { task }, "Care task updated");
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/nurse/check-ins
 * Structured nurse check-in form with symptoms, well-being, medication status, observations, and escalation.
 */
exports.createPatientCheckIn = async (req, res, next) => {
  try {
    assertRequired(req.body, ["patientId", "patientStatus", "nurseObservations"]);
    const {
      patientId,
      patientStatus,
      symptomsReported = "",
      generalWellBeing = "GOOD",
      medicationAdherenceStatus = "ALL_TAKEN",
      additionalConcerns = "",
      nurseObservations,
      followUpRequired = false,
      nextFollowUpDate,
      contactFamilyRequired = false,
      familyContactNotes = "",
      notifyDoctorRequired = false,
      doctorEscalationNotes = ""
    } = req.body;

    const { patient } = await verifyPatientAccess(req.auth, patientId);

    const checkIn = await PatientCheckIn.create({
      patientId: patient._id,
      nurseId: req.auth.profileId,
      checkInDate: new Date(),
      patientStatus,
      symptomsReported: sanitizeString(symptomsReported, 1000),
      generalWellBeing,
      medicationAdherenceStatus,
      additionalConcerns: sanitizeString(additionalConcerns, 1000),
      nurseObservations: sanitizeString(nurseObservations, 2000),
      followUpRequired: Boolean(followUpRequired),
      nextFollowUpDate: nextFollowUpDate ? new Date(nextFollowUpDate) : undefined,
      contactFamilyRequired: Boolean(contactFamilyRequired),
      familyContactNotes: sanitizeString(familyContactNotes, 500),
      notifyDoctorRequired: Boolean(notifyDoctorRequired),
      doctorNotified: Boolean(notifyDoctorRequired),
      doctorEscalationNotes: sanitizeString(doctorEscalationNotes, 1000)
    });

    patient.lastCheckInAt = checkIn.checkInDate;
    if (nextFollowUpDate) {
      patient.nextFollowUpAt = new Date(nextFollowUpDate);
    }
    if (patientStatus === "CRITICAL") {
      patient.carePriority = "CRITICAL";
    } else if (patientStatus === "NEEDS_ATTENTION" && patient.carePriority === "ROUTINE") {
      patient.carePriority = "HIGH";
    }
    await patient.save();

    if (followUpRequired) {
      await CareTask.create({
        patientId: patient._id,
        assignedNurseId: req.auth.profileId,
        createdByUserId: req.auth.userId,
        title: `Follow-up Check-in: ${patient.name}`,
        description: `Scheduled follow-up after check-in (${patientStatus}). ${additionalConcerns}`,
        taskType: "CHECK_IN",
        priority: patientStatus === "CRITICAL" ? "URGENT" : "HIGH",
        dueAt: nextFollowUpDate ? new Date(nextFollowUpDate) : new Date(Date.now() + 24 * 60 * 60 * 1000)
      });
    }

    const notifyRoles = ["PATIENT"];
    if (notifyDoctorRequired) notifyRoles.push("DOCTOR");
    if (contactFamilyRequired) notifyRoles.push("FAMILY_MEMBER");

    await emitCareTimelineEvent({
      patientId: patient._id,
      eventType: "NURSE_CHECKIN_RECORDED",
      title: `Nurse Check-in (${patientStatus})`,
      description: `Observations: ${checkIn.nurseObservations}${symptomsReported ? ` | Symptoms: ${symptomsReported}` : ""}`,
      initiatingUserId: req.auth.userId,
      initiatingRole: "NURSE",
      initiatingName: req.auth.user.name,
      visibilityCategory: notifyDoctorRequired ? "CLINICAL" : "CARE_UPDATE",
      metadata: { checkInId: checkIn._id, patientStatus, notifyDoctorRequired, contactFamilyRequired },
      notifyRoles,
      notificationType: "DOCTOR_UPDATE",
      notificationTitle: notifyDoctorRequired
        ? `Nurse Escalation: ${patient.name} (${patientStatus})`
        : `Care Check-in: ${patient.name}`,
      notificationMessage: `${req.auth.user.name}: ${checkIn.nurseObservations.slice(0, 120)}`,
      notificationPriority: patientStatus === "CRITICAL" ? "URGENT" : notifyDoctorRequired ? "HIGH" : "NORMAL",
      familyScope: "careUpdates",
      relatedEntityType: "PatientCheckIn",
      relatedEntityId: checkIn._id.toString()
    });

    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: "NURSE",
      actorEmail: req.auth.user.email,
      action: "PATIENT_CHECKIN_RECORDED",
      resourceType: "PatientCheckIn",
      resourceId: checkIn._id,
      patientId: patient._id,
      ipAddress: req.ip
    });

    return sendSuccess(res, { checkIn }, "Patient check-in saved", 201);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/nurse/family-contact
 * Nurse contacts authorized family member and logs the attempt.
 */
exports.contactFamilyMember = async (req, res, next) => {
  try {
    assertRequired(req.body, ["patientId", "familyRelationshipId", "subject", "message"]);
    const {
      patientId,
      familyRelationshipId,
      subject,
      message,
      contactMethod = "ASSISTANCE_REQUEST"
    } = req.body;

    const { patient } = await verifyPatientAccess(req.auth, patientId);

    const rel = await FamilyRelationship.findOne({
      _id: familyRelationshipId,
      patientId: patient._id,
      consentStatus: "ACTIVE"
    }).populate("familyUserId", "name email phone");

    if (!rel) {
      throw new ApiError(404, "Authorized family contact not found for this patient");
    }

    const log = await FamilyContactLog.create({
      patientId: patient._id,
      nurseId: req.auth.profileId,
      familyRelationshipId: rel._id,
      familyUserId: rel.familyUserId._id,
      contactMethod,
      subject: sanitizeString(subject, 200),
      message: sanitizeString(message, 1500),
      responseStatus: "AWAITING_RESPONSE"
    });

    await createNotification({
      recipientUserId: rel.familyUserId._id,
      patientId: patient._id,
      type: "FAMILY_ASSISTANCE_REQUESTED",
      title: `Care Coordinator Outreach: ${subject}`,
      message: `Nurse ${req.auth.user.name} regarding ${patient.name}: ${message}`,
      priority: "HIGH",
      relatedEntityType: "FamilyContactLog",
      relatedEntityId: log._id.toString()
    });

    await emitCareTimelineEvent({
      patientId: patient._id,
      eventType: "FAMILY_CONTACTED_BY_NURSE",
      title: `Family Contacted (${rel.familyUserId.name})`,
      description: `${subject}: ${message}`,
      initiatingUserId: req.auth.userId,
      initiatingRole: "NURSE",
      initiatingName: req.auth.user.name,
      visibilityCategory: "FAMILY_CONTACT",
      metadata: { familyContactLogId: log._id }
    });

    return sendSuccess(res, { contactLog: log }, "Family communication logged and notified", 201);
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/nurse/family-contact/:logId
 * Record whether family responded, or escalate unresolved situation to the Doctor.
 */
exports.updateFamilyContactLog = async (req, res, next) => {
  try {
    const log = await FamilyContactLog.findById(req.params.logId);
    if (!log) {
      throw new ApiError(404, "Family contact log not found");
    }

    const { patient } = await verifyPatientAccess(req.auth, log.patientId);
    const { responseStatus, familyResponseNote, escalateToDoctor, escalationNotes } = req.body;

    if (responseStatus) {
      log.responseStatus = responseStatus;
      if (responseStatus === "RESPONDED") {
        log.respondedAt = new Date();
      }
    }
    if (familyResponseNote !== undefined) {
      log.familyResponseNote = sanitizeString(familyResponseNote, 1000);
    }

    if (escalateToDoctor) {
      if (!patient.primaryDoctorId) {
        throw new ApiError(400, "No primary doctor assigned to escalate to");
      }
      log.responseStatus = "ESCALATED_TO_DOCTOR";
      log.escalatedToDoctorId = patient.primaryDoctorId;
      log.escalationNotes = sanitizeString(escalationNotes, 1000) || "Family unreachable / unresolved concern";
      log.escalatedAt = new Date();

      await emitCareTimelineEvent({
        patientId: patient._id,
        eventType: "NURSE_ESCALATED_TO_DOCTOR",
        title: "Unresolved Concern Escalated to Doctor",
        description: `Nurse ${req.auth.user.name} escalated "${log.subject}" to attending doctor. Note: ${log.escalationNotes}`,
        initiatingUserId: req.auth.userId,
        initiatingRole: "NURSE",
        initiatingName: req.auth.user.name,
        visibilityCategory: "CLINICAL",
        notifyRoles: ["DOCTOR"],
        notificationType: "DOCTOR_UPDATE",
        notificationTitle: `Urgent Nurse Escalation: ${patient.name}`,
        notificationMessage: `Nurse ${req.auth.user.name} escalated an unresolved situation: ${log.escalationNotes}`,
        notificationPriority: "HIGH",
        relatedEntityType: "FamilyContactLog",
        relatedEntityId: log._id.toString()
      });
    }

    await log.save();
    return sendSuccess(res, { contactLog: log }, "Family contact log updated");
  } catch (err) {
    next(err);
  }
};
