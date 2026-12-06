const User = require("../models/User");
const Patient = require("../models/Patient");
const Doctor = require("../models/Doctor");
const Nurse = require("../models/Nurse");
const Appointment = require("../models/Appointment");
const AuditLog = require("../models/AuditLog");
const PlatformSetting = require("../models/PlatformSetting");
const ApiError = require("../utils/ApiError");
const { sendSuccess, sendPaginated } = require("../utils/response");
const { recordAudit } = require("../services/auditService");
const { parsePagination, sanitizeString } = require("../validators/validators");

/**
 * GET /api/v1/admin/overview
 * Platform-level statistics only (least-privilege: no clinical record contents).
 */
exports.getAdminOverview = async (req, res, next) => {
  try {
    const [
      totalPatients,
      totalDoctors,
      totalNurses,
      activeFamilyAccounts,
      pendingApprovalsCount,
      apptStatsRaw,
      recentAuditLogs
    ] = await Promise.all([
      User.countDocuments({ role: "PATIENT" }),
      User.countDocuments({ role: "DOCTOR" }),
      User.countDocuments({ role: "NURSE" }),
      User.countDocuments({ role: "FAMILY_MEMBER", status: "ACTIVE" }),
      User.countDocuments({ status: "PENDING_APPROVAL" }),
      Appointment.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      AuditLog.find().sort({ createdAt: -1 }).limit(20).lean()
    ]);

    const appointmentStats = {
      total: 0,
      Pending: 0,
      Approved: 0,
      Completed: 0,
      Rejected: 0,
      Cancelled: 0
    };
    for (const row of apptStatsRaw) {
      appointmentStats[row._id] = row.count;
      appointmentStats.total += row.count;
    }

    return sendSuccess(res, {
      metrics: {
        totalPatients,
        totalDoctors,
        totalNurses,
        activeFamilyAccounts,
        pendingApprovalsCount
      },
      appointmentStats,
      recentAuditLogs
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/admin/users
 */
exports.listUsers = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = {};
    if (req.query.role) filter.role = req.query.role;
    if (req.query.status) filter.status = req.query.status;
    if (req.query.search) {
      const rx = new RegExp(sanitizeString(req.query.search, 80), "i");
      filter.$or = [{ name: rx }, { email: rx }];
    }

    const [users, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      User.countDocuments(filter)
    ]);

    return sendPaginated(res, users, total, page, limit);
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/admin/users/:userId/status
 * Approve, verify, or suspend user accounts (including Doctor & Nurse verification).
 */
exports.updateUserStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!["ACTIVE", "PENDING_APPROVAL", "SUSPENDED"].includes(status)) {
      throw new ApiError(400, "Invalid account status");
    }

    const user = await User.findById(req.params.userId);
    if (!user) {
      throw new ApiError(404, "User not found");
    }

    if (user._id.toString() === req.auth.userId.toString() && status !== "ACTIVE") {
      throw new ApiError(400, "You cannot suspend your own administrator account");
    }

    user.status = status;
    if (status === "SUSPENDED") {
      user.tokenVersion += 1;
    }
    await user.save();

    const verified = status === "ACTIVE";
    if (user.role === "DOCTOR") {
      await Doctor.findOneAndUpdate({ userId: user._id }, { $set: { isVerified: verified } });
    } else if (user.role === "NURSE") {
      await Nurse.findOneAndUpdate({ userId: user._id }, { $set: { isVerified: verified } });
    }

    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: "ADMIN",
      actorEmail: req.auth.user.email,
      action: `USER_STATUS_${status}`,
      resourceType: "User",
      resourceId: user._id,
      ipAddress: req.ip
    });

    return sendSuccess(res, { user }, `User account status set to ${status}`);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/admin/care-assignments
 * Lists patients with only basic identity + assigned doctor/nurse (no clinical records).
 */
exports.listCareAssignments = async (req, res, next) => {
  try {
    const [patients, doctors, nurses] = await Promise.all([
      Patient.find()
        .select("name username carePriority primaryDoctorId assignedNurseId")
        .populate("primaryDoctorId", "name specialty")
        .populate("assignedNurseId", "name department")
        .sort({ name: 1 })
        .lean(),
      Doctor.find({ isVerified: true }).select("name specialty").sort({ name: 1 }).lean(),
      Nurse.find({ isVerified: true }).select("name department").sort({ name: 1 }).lean()
    ]);

    return sendSuccess(res, { patients, doctors, nurses });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/admin/care-assignments/:patientId
 * Assign nurse and/or primary doctor to a patient.
 */
exports.assignCareTeam = async (req, res, next) => {
  try {
    const { patientId } = req.params;
    const { primaryDoctorId, assignedNurseId, carePriority } = req.body;

    const patient = await Patient.findById(patientId);
    if (!patient) throw new ApiError(404, "Patient not found");

    if (primaryDoctorId) {
      const doc = await Doctor.findById(primaryDoctorId);
      if (!doc) throw new ApiError(404, "Doctor not found");
      patient.primaryDoctorId = doc._id;
      if (!patient.authorizedDoctorIds.some((id) => id.toString() === doc._id.toString())) {
        patient.authorizedDoctorIds.push(doc._id);
      }
    }
    if (assignedNurseId) {
      const nurse = await Nurse.findById(assignedNurseId);
      if (!nurse) throw new ApiError(404, "Nurse not found");
      patient.assignedNurseId = nurse._id;
    }
    if (carePriority && ["LOW", "ROUTINE", "MODERATE", "HIGH", "CRITICAL"].includes(carePriority)) {
      patient.carePriority = carePriority;
    }

    await patient.save();

    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: "ADMIN",
      actorEmail: req.auth.user.email,
      action: "CARE_TEAM_ASSIGNED",
      resourceType: "Patient",
      resourceId: patient._id,
      patientId: patient._id,
      ipAddress: req.ip,
      details: { primaryDoctorId, assignedNurseId, carePriority }
    });

    const updated = await Patient.findById(patient._id)
      .select("name carePriority primaryDoctorId assignedNurseId")
      .populate("primaryDoctorId", "name specialty")
      .populate("assignedNurseId", "name department")
      .lean();

    return sendSuccess(res, { patient: updated }, "Care team assignment updated");
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/admin/audit-logs
 */
exports.getAuditLogs = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = {};
    if (req.query.action) filter.action = req.query.action;
    if (req.query.status) filter.status = req.query.status;

    const [logs, total] = await Promise.all([
      AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      AuditLog.countDocuments(filter)
    ]);

    return sendPaginated(res, logs, total, page, limit);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/admin/settings & PUT /api/v1/admin/settings
 */
exports.getPlatformSettings = async (req, res, next) => {
  try {
    const settings = await PlatformSetting.find().sort({ key: 1 }).lean();
    return sendSuccess(res, settings);
  } catch (err) {
    next(err);
  }
};

exports.upsertPlatformSetting = async (req, res, next) => {
  try {
    const { key, value, description = "" } = req.body;
    if (!key) throw new ApiError(400, "Setting key is required");

    const setting = await PlatformSetting.findOneAndUpdate(
      { key: sanitizeString(key, 80) },
      {
        $set: {
          value,
          description: sanitizeString(description, 300),
          updatedByUserId: req.auth.userId
        }
      },
      { new: true, upsert: true }
    );

    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: "ADMIN",
      actorEmail: req.auth.user.email,
      action: "PLATFORM_SETTING_UPDATED",
      resourceType: "PlatformSetting",
      resourceId: setting.key,
      ipAddress: req.ip
    });

    return sendSuccess(res, { setting }, "Platform setting saved");
  } catch (err) {
    next(err);
  }
};
