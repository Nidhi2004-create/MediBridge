const mongoose = require("mongoose");
const Patient = require("../models/Patient");
const Appointment = require("../models/Appointment");
const Prescription = require("../models/Prescription");
const FamilyRelationship = require("../models/FamilyRelationship");
const ApiError = require("../utils/ApiError");
const { recordAudit } = require("../services/auditService");

/**
 * Checks whether the authenticated user has access to a given patientId
 * and returns { patient, relationship }.
 * Enforces strict least-privilege rules across all roles.
 */
async function verifyPatientAccess(auth, patientId, requiredScope = null) {
  if (!patientId || !mongoose.Types.ObjectId.isValid(patientId)) {
    throw new ApiError(400, "Invalid patient ID");
  }

  const patient = await Patient.findById(patientId);
  if (!patient) {
    throw new ApiError(404, "Patient not found");
  }

  const { user, role, profileId } = auth;

  if (role === "PATIENT") {
    if (!patient.userId || patient.userId.toString() !== user._id.toString()) {
      throw new ApiError(403, "You can only access your own patient records");
    }
    return { patient, relationship: null };
  }

  if (role === "DOCTOR") {
    if (!profileId) {
      throw new ApiError(403, "Doctor profile not found");
    }
    const isPrimary =
      patient.primaryDoctorId && patient.primaryDoctorId.toString() === profileId.toString();
    const isAuthorizedList = (patient.authorizedDoctorIds || []).some(
      (id) => id.toString() === profileId.toString()
    );

    if (isPrimary || isAuthorizedList) {
      return { patient, relationship: null };
    }

    const hasAppt = await Appointment.exists({
      patientId: patient._id,
      doctorId: profileId,
      status: { $in: ["Pending", "Approved", "Completed", "Rescheduled"] }
    });
    if (hasAppt) {
      return { patient, relationship: null };
    }

    const hasRx = await Prescription.exists({
      patientId: patient._id,
      doctorId: profileId
    });
    if (hasRx) {
      return { patient, relationship: null };
    }

    throw new ApiError(403, "Access denied: patient is not assigned or authorized for you");
  }

  if (role === "NURSE") {
    if (!profileId) {
      throw new ApiError(403, "Nurse profile not found");
    }
    if (!patient.assignedNurseId || patient.assignedNurseId.toString() !== profileId.toString()) {
      throw new ApiError(403, "Access denied: patient is not assigned to you");
    }
    return { patient, relationship: null };
  }

  if (role === "FAMILY_MEMBER") {
    const relationship = await FamilyRelationship.findOne({
      patientId: patient._id,
      familyUserId: user._id,
      consentStatus: "ACTIVE"
    });
    if (!relationship) {
      throw new ApiError(403, "Access denied: active patient consent is required");
    }
    if (requiredScope && !relationship.permissions?.[requiredScope]) {
      throw new ApiError(
        403,
        `Access denied: patient has not granted '${requiredScope}' visibility`
      );
    }
    return { patient, relationship };
  }

  // Least-privilege: ADMIN cannot freely read clinical records
  throw new ApiError(403, "Administrators do not have direct access to clinical patient records");
}

function requirePatientAccess(requiredScope = null, paramKey = "patientId") {
  return async (req, res, next) => {
    const rawId =
      req.params[paramKey] ||
      req.params.id ||
      req.query.patientId ||
      req.body.patientId;

    try {
      const result = await verifyPatientAccess(req.auth, rawId, requiredScope);
      req.patientAccess = result;
      next();
    } catch (err) {
      if (err.statusCode === 403 && req.auth) {
        recordAudit({
          actorUserId: req.auth.userId,
          actorRole: req.auth.role,
          actorEmail: req.auth.user.email,
          action: "UNAUTHORIZED_PATIENT_ACCESS_ATTEMPT",
          resourceType: "Patient",
          resourceId: rawId || "",
          patientId: mongoose.Types.ObjectId.isValid(rawId) ? rawId : null,
          status: "DENIED",
          ipAddress: req.ip,
          details: { scope: requiredScope, path: req.originalUrl }
        });
      }
      next(err);
    }
  };
}

module.exports = {
  verifyPatientAccess,
  requirePatientAccess
};
