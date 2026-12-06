const Appointment = require("../models/Appointment");
const Doctor = require("../models/Doctor");
const Patient = require("../models/Patient");
const ApiError = require("../utils/ApiError");
const { sendSuccess } = require("../utils/response");
const { verifyPatientAccess } = require("../middleware/accessControl");
const { emitCareTimelineEvent } = require("../services/careCoordinationService");
const { recordAudit } = require("../services/auditService");
const { assertRequired, sanitizeString } = require("../validators/validators");

/**
 * POST /api/v1/appointments
 * Book an appointment. Patient uses own patientId; Family with appointments permission may book for linked patient.
 */
exports.bookAppointment = async (req, res, next) => {
  try {
    assertRequired(req.body, ["doctorId", "date", "reason"]);
    const { doctorId, date, time = "10:00 AM", reason, type = "In-Person" } = req.body;

    let targetPatientId = req.body.patientId;
    if (req.auth.role === "PATIENT") {
      targetPatientId = req.auth.profileId;
    } else if (!targetPatientId) {
      throw new ApiError(400, "patientId is required");
    }

    const { patient } = await verifyPatientAccess(req.auth, targetPatientId, "appointments");

    const doctor = await Doctor.findById(doctorId);
    if (!doctor || !doctor.isVerified) {
      throw new ApiError(404, "Selected doctor not found or not verified");
    }

    // Check slot collision
    const conflict = await Appointment.findOne({
      doctorId: doctor._id,
      date: String(date),
      time: String(time),
      status: { $in: ["Pending", "Approved", "Rescheduled"] }
    });
    if (conflict) {
      throw new ApiError(409, `The ${time} slot on ${date} is already booked for ${doctor.name}`);
    }

    const normalizedType = ["In-Person", "Online Video", "Audio Consult", "Follow-Up"].includes(type)
      ? type
      : String(type).toLowerCase().includes("video") || String(type).toLowerCase().includes("online")
      ? "Online Video"
      : "In-Person";

    const appointment = await Appointment.create({
      doctorId: doctor._id,
      patientId: patient._id,
      patientName: patient.name,
      patientEmail: patient.username || req.auth.user.email,
      patientPhone: patient.phone || req.auth.user.phone,
      date: sanitizeString(date, 20),
      time: sanitizeString(time, 20),
      reason: sanitizeString(reason, 500),
      type: normalizedType,
      fee: doctor.consultationFee || 500,
      status: "Pending",
      bookedByUserId: req.auth.userId
    });

    // Authorize doctor on patient record so doctor can review history before appointment
    await Patient.findByIdAndUpdate(patient._id, {
      $addToSet: { authorizedDoctorIds: doctor._id },
      ...(!patient.primaryDoctorId ? { $set: { primaryDoctorId: doctor._id } } : {})
    });

    const populated = await Appointment.findById(appointment._id)
      .populate("doctorId", "name specialty phone address")
      .populate("patientId", "name age gender bloodGroup phone")
      .lean();

    await emitCareTimelineEvent({
      patientId: patient._id,
      eventType: "APPOINTMENT_BOOKED",
      title: `Appointment Requested with ${doctor.name}`,
      description: `${normalizedType} on ${date} at ${time} for "${appointment.reason}"`,
      initiatingUserId: req.auth.userId,
      initiatingRole: req.auth.role,
      initiatingName: req.auth.user.name,
      visibilityCategory: "APPOINTMENT",
      metadata: { appointmentId: appointment._id, doctorId: doctor._id },
      deduplicationKey: `appt-booked:${appointment._id}`,
      notifyRoles: ["DOCTOR", "NURSE"],
      notificationType: "APPOINTMENT_BOOKED",
      notificationTitle: "New Appointment Request",
      notificationMessage: `${patient.name} requested an appointment with ${doctor.name} on ${date} at ${time}.`,
      familyScope: "appointments",
      relatedEntityType: "Appointment",
      relatedEntityId: appointment._id.toString()
    });

    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: req.auth.role,
      actorEmail: req.auth.user.email,
      action: "APPOINTMENT_BOOKED",
      resourceType: "Appointment",
      resourceId: appointment._id,
      patientId: patient._id,
      ipAddress: req.ip
    });

    return sendSuccess(res, { appointment: populated }, "Appointment requested successfully", 201);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/appointments
 * Returns appointments strictly scoped to the authenticated user's role & permissions.
 */
exports.getMyAppointments = async (req, res, next) => {
  try {
    const { role, profileId } = req.auth;
    let query = {};

    if (role === "PATIENT") {
      query = { patientId: profileId };
    } else if (role === "DOCTOR") {
      query = { doctorId: profileId };
    } else if (role === "NURSE") {
      const assignedPatients = await Patient.find({ assignedNurseId: profileId }).select("_id").lean();
      query = { patientId: { $in: assignedPatients.map((p) => p._id) } };
    } else if (role === "FAMILY_MEMBER") {
      const patientId = req.query.patientId;
      if (!patientId) {
        throw new ApiError(400, "patientId query parameter is required");
      }
      await verifyPatientAccess(req.auth, patientId, "appointments");
      query = { patientId };
    } else {
      throw new ApiError(403, "Role not permitted to view clinical appointments list");
    }

    if (req.query.status) {
      query.status = req.query.status;
    }

    const appointments = await Appointment.find(query)
      .populate("doctorId", "name specialty phone address consultationFee")
      .populate("patientId", "name age gender bloodGroup phone carePriority")
      .sort({ date: -1, createdAt: -1 })
      .lean();

    return sendSuccess(res, appointments);
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/appointments/:id/status
 * Doctor can Approve, Reject (with reason), Reschedule, or Complete (with consultationNotes).
 */
exports.updateAppointmentStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, rejectionReason, consultationNotes, notes, newDate, newTime } = req.body;

    const appointment = await Appointment.findById(id).populate("doctorId", "name specialty");
    if (!appointment) {
      throw new ApiError(404, "Appointment not found");
    }

    if (req.auth.role !== "DOCTOR" || appointment.doctorId._id.toString() !== req.auth.profileId.toString()) {
      throw new ApiError(403, "Only the assigned doctor can update this appointment");
    }

    const allowedStatuses = ["Approved", "Rejected", "Rescheduled", "Completed"];
    if (!allowedStatuses.includes(status)) {
      throw new ApiError(400, `Status must be one of: ${allowedStatuses.join(", ")}`);
    }

    if (status === "Rejected" && (!rejectionReason || !String(rejectionReason).trim())) {
      throw new ApiError(400, "A rejection reason is required when rejecting an appointment");
    }

    if (status === "Rescheduled") {
      if (!newDate || !newTime) {
        throw new ApiError(400, "newDate and newTime are required to reschedule");
      }
      appointment.rescheduledFrom = { date: appointment.date, time: appointment.time };
      appointment.date = sanitizeString(newDate, 20);
      appointment.time = sanitizeString(newTime, 20);
    }

    appointment.status = status;
    if (rejectionReason) appointment.rejectionReason = sanitizeString(rejectionReason, 500);
    if (consultationNotes) appointment.consultationNotes = sanitizeString(consultationNotes, 2000);
    if (notes) appointment.notes = sanitizeString(notes, 1000);

    await appointment.save();

    const notifMap = {
      Approved: "APPOINTMENT_APPROVED",
      Rejected: "APPOINTMENT_REJECTED",
      Rescheduled: "APPOINTMENT_RESCHEDULED",
      Completed: "APPOINTMENT_COMPLETED"
    };

    const desc =
      status === "Rejected"
        ? `Rejected by ${appointment.doctorId.name}: ${appointment.rejectionReason}`
        : status === "Rescheduled"
        ? `Rescheduled by ${appointment.doctorId.name} to ${appointment.date} at ${appointment.time}`
        : status === "Completed"
        ? `Consultation completed by ${appointment.doctorId.name}.${appointment.consultationNotes ? ` Notes: ${appointment.consultationNotes}` : ""}`
        : `Approved by ${appointment.doctorId.name} for ${appointment.date} at ${appointment.time}`;

    await emitCareTimelineEvent({
      patientId: appointment.patientId,
      eventType: notifMap[status],
      title: `Appointment ${status}`,
      description: desc,
      initiatingUserId: req.auth.userId,
      initiatingRole: "DOCTOR",
      initiatingName: req.auth.user.name,
      visibilityCategory: "APPOINTMENT",
      metadata: { appointmentId: appointment._id, status },
      deduplicationKey: `appt-status:${appointment._id}:${status}:${appointment.updatedAt.getTime()}`,
      notifyRoles: ["PATIENT", "NURSE", "FAMILY_MEMBER"],
      notificationType: notifMap[status],
      notificationTitle: `Appointment ${status}`,
      notificationMessage: desc,
      familyScope: "appointments",
      relatedEntityType: "Appointment",
      relatedEntityId: appointment._id.toString()
    });

    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: req.auth.role,
      actorEmail: req.auth.user.email,
      action: `APPOINTMENT_${status.toUpperCase()}`,
      resourceType: "Appointment",
      resourceId: appointment._id,
      patientId: appointment.patientId,
      ipAddress: req.ip
    });

    return sendSuccess(res, { appointment }, `Appointment marked as ${status}`);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/appointments/:id/cancel
 * Patient cancels Pending or Approved appointment (cannot cancel Completed/Rejected).
 */
exports.cancelAppointment = async (req, res, next) => {
  try {
    const appointment = await Appointment.findById(req.params.id).populate("doctorId", "name");
    if (!appointment) {
      throw new ApiError(404, "Appointment not found");
    }

    await verifyPatientAccess(req.auth, appointment.patientId, "appointments");
    if (!["PATIENT", "FAMILY_MEMBER"].includes(req.auth.role)) {
      throw new ApiError(403, "Only the patient or authorized family member may cancel");
    }

    if (["Completed", "Rejected", "Cancelled"].includes(appointment.status)) {
      throw new ApiError(400, `Cannot cancel an appointment that is already ${appointment.status}`);
    }

    appointment.status = "Cancelled";
    appointment.cancellationReason = sanitizeString(req.body.reason, 400) || "Cancelled by patient";
    await appointment.save();

    await emitCareTimelineEvent({
      patientId: appointment.patientId,
      eventType: "APPOINTMENT_CANCELLED",
      title: "Appointment Cancelled",
      description: `Appointment with ${appointment.doctorId?.name || "Doctor"} on ${appointment.date} was cancelled (${appointment.cancellationReason}).`,
      initiatingUserId: req.auth.userId,
      initiatingRole: req.auth.role,
      initiatingName: req.auth.user.name,
      visibilityCategory: "APPOINTMENT",
      deduplicationKey: `appt-cancel:${appointment._id}`,
      notifyRoles: ["DOCTOR", "NURSE"],
      notificationType: "APPOINTMENT_CANCELLED",
      notificationTitle: "Appointment Cancelled",
      notificationMessage: `${appointment.patientName} cancelled the appointment on ${appointment.date} (${appointment.time}).`,
      relatedEntityType: "Appointment",
      relatedEntityId: appointment._id.toString()
    });

    return sendSuccess(res, { appointment }, "Appointment cancelled successfully");
  } catch (err) {
    next(err);
  }
};
