const Doctor = require("../models/Doctor");
const Patient = require("../models/Patient");
const Appointment = require("../models/Appointment");
const Prescription = require("../models/Prescription");
const CareTimelineEvent = require("../models/CareTimelineEvent");
const Notification = require("../models/Notification");
const ApiError = require("../utils/ApiError");
const { sendSuccess } = require("../utils/response");
const { verifyPatientAccess } = require("../middleware/accessControl");
const { emitCareTimelineEvent } = require("../services/careCoordinationService");
const { calculatePatientAdherence } = require("../services/medicationService");
const { sanitizeString } = require("../validators/validators");

/**
 * Public catalog of verified doctors for browsing and booking.
 */
exports.listPublicDoctors = async (req, res, next) => {
  try {
    const { specialty, search } = req.query;
    const filter = { isVerified: true };

    if (specialty && specialty !== "All") {
      filter.specialty = { $regex: new RegExp(specialty, "i") };
    }
    if (search) {
      const rx = new RegExp(sanitizeString(search, 80), "i");
      filter.$or = [{ name: rx }, { specialty: rx }, { address: rx }];
    }

    const doctors = await Doctor.find(filter)
      .sort({ rating: -1, name: 1 })
      .lean();

    return sendSuccess(res, doctors);
  } catch (err) {
    next(err);
  }
};

exports.getPublicDoctorById = async (req, res, next) => {
  try {
    const doctor = await Doctor.findById(req.params.id).lean();
    if (!doctor) {
      throw new ApiError(404, "Doctor not found");
    }

    // Also compute booked slots for requested date if passed
    let bookedSlots = [];
    if (req.query.date) {
      const appts = await Appointment.find({
        doctorId: doctor._id,
        date: String(req.query.date),
        status: { $in: ["Pending", "Approved", "Rescheduled"] }
      })
        .select("time")
        .lean();
      bookedSlots = appts.map((a) => a.time);
    }

    return sendSuccess(res, { doctor, bookedSlots });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/doctors/me/overview
 * Authenticated Doctor's clinical dashboard overview.
 */
exports.getMyOverview = async (req, res, next) => {
  try {
    const doctorId = req.auth.profileId;
    if (!doctorId) {
      throw new ApiError(404, "Doctor profile not found");
    }

    const doctor = await Doctor.findById(doctorId).lean();
    const todayStr = new Date().toISOString().slice(0, 10);

    const [appointments, assignedPatients, recentPrescriptions, notifications] = await Promise.all([
      Appointment.find({ doctorId })
        .populate("patientId", "name age gender bloodGroup carePriority vitals")
        .sort({ date: 1, createdAt: -1 })
        .lean(),
      Patient.find({
        $or: [{ primaryDoctorId: doctorId }, { authorizedDoctorIds: doctorId }]
      })
        .populate("assignedNurseId", "name phone")
        .sort({ name: 1 })
        .lean(),
      Prescription.find({ doctorId }).sort({ prescriptionDate: -1 }).limit(10).lean(),
      Notification.find({ recipientUserId: req.auth.userId }).sort({ createdAt: -1 }).limit(10).lean()
    ]);

    const todayAppointments = appointments.filter(
      (a) => a.date === todayStr && ["Approved", "Rescheduled", "Completed"].includes(a.status)
    );
    const pendingRequests = appointments.filter((a) => a.status === "Pending");
    const upcomingFollowUps = appointments.filter(
      (a) => a.date > todayStr && ["Approved", "Rescheduled"].includes(a.status)
    );

    const patientIds = assignedPatients.map((p) => p._id);
    const recentUpdates = await CareTimelineEvent.find({
      patientId: { $in: patientIds }
    })
      .populate("patientId", "name carePriority")
      .sort({ createdAt: -1 })
      .limit(12)
      .lean();

    // Compute adherence & identify patients requiring attention
    const patientsWithAdherence = await Promise.all(
      assignedPatients.map(async (p) => {
        const adherence = await calculatePatientAdherence(p._id, 14);
        const needsAttention =
          ["HIGH", "CRITICAL"].includes(p.carePriority) ||
          (adherence.adherencePercent !== null && adherence.adherencePercent < 75) ||
          adherence.missedCount > 0;
        return {
          ...p,
          adherence,
          needsAttention
        };
      })
    );

    const patientsRequiringAttention = patientsWithAdherence.filter((p) => p.needsAttention);

    return sendSuccess(res, {
      doctor,
      stats: {
        todayAppointmentsCount: todayAppointments.length,
        pendingRequestsCount: pendingRequests.length,
        totalAssignedPatients: assignedPatients.length,
        upcomingFollowUpsCount: upcomingFollowUps.length,
        attentionRequiredCount: patientsRequiringAttention.length
      },
      todayAppointments,
      pendingRequests,
      upcomingFollowUps,
      patients: patientsWithAdherence,
      patientsRequiringAttention,
      recentPrescriptions,
      recentUpdates,
      notifications
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/doctors/me/patients
 * Returns only patients authorized/assigned to the authenticated doctor.
 */
exports.getMyPatients = async (req, res, next) => {
  try {
    const doctorId = req.auth.profileId;
    const apptPatientIds = await Appointment.distinct("patientId", { doctorId });
    const rxPatientIds = await Prescription.distinct("patientId", { doctorId });

    const patients = await Patient.find({
      $or: [
        { primaryDoctorId: doctorId },
        { authorizedDoctorIds: doctorId },
        { _id: { $in: apptPatientIds } },
        { _id: { $in: rxPatientIds } }
      ]
    })
      .populate("assignedNurseId", "name department phone")
      .sort({ name: 1 })
      .lean();

    const search = sanitizeString(req.query.search, 80).toLowerCase();
    const filtered = search
      ? patients.filter(
          (p) =>
            p.name.toLowerCase().includes(search) ||
            (p.medicalHistory || []).some((m) => m.toLowerCase().includes(search))
        )
      : patients;

    const enriched = await Promise.all(
      filtered.map(async (p) => ({
        ...p,
        adherence: await calculatePatientAdherence(p._id, 14)
      }))
    );

    return sendSuccess(res, enriched);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/doctors/patients/:patientId/clinical-notes
 */
exports.addClinicalNote = async (req, res, next) => {
  try {
    const { patientId } = req.params;
    const { patient } = await verifyPatientAccess(req.auth, patientId);

    const note = sanitizeString(req.body.note, 2000);
    if (!note) {
      throw new ApiError(400, "Clinical note cannot be empty");
    }

    const event = await emitCareTimelineEvent({
      patientId: patient._id,
      eventType: "DOCTOR_CLINICAL_NOTE",
      title: `Clinical Note by ${req.auth.user.name}`,
      description: note,
      initiatingUserId: req.auth.userId,
      initiatingRole: "DOCTOR",
      initiatingName: req.auth.user.name,
      visibilityCategory: "CLINICAL",
      notifyRoles: ["NURSE", "PATIENT"],
      notificationType: "DOCTOR_UPDATE",
      notificationTitle: `Clinical Note Added: ${patient.name}`,
      notificationMessage: `${req.auth.user.name}: ${note.slice(0, 100)}`,
      familyScope: "careUpdates"
    });

    return sendSuccess(res, { event }, "Clinical note saved", 201);
  } catch (err) {
    next(err);
  }
};
