const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Patient = require("../models/Patient");
const Doctor = require("../models/Doctor");
const Nurse = require("../models/Nurse");
const FamilyRelationship = require("../models/FamilyRelationship");
const ApiError = require("../utils/ApiError");
const env = require("../config/env");
const {
  signAccessToken,
  signRefreshToken,
  resolveAuthContext
} = require("../middleware/authMiddleware");
const { assertRequired, isValidEmail, sanitizeString } = require("../validators/validators");
const { sendSuccess } = require("../utils/response");
const { recordAudit } = require("../services/auditService");
const { createNotification } = require("../services/careCoordinationService");

const PUBLIC_REGISTRATION_ROLES = ["PATIENT", "DOCTOR", "NURSE", "FAMILY_MEMBER"];

function sanitizeUserResponse(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    username: user.username,
    role: user.role,
    phone: user.phone,
    status: user.status,
    notificationPreferences: user.notificationPreferences,
    lastLoginAt: user.lastLoginAt
  };
}

exports.register = async (req, res, next) => {
  try {
    const {
      name,
      email,
      password,
      role = "PATIENT",
      phone = "",
      age,
      gender,
      bloodGroup,
      address,
      specialty,
      qualification,
      registrationNumber,
      consultationFee,
      licenseNumber,
      department,
      patientEmail,
      relationship
    } = req.body;

    assertRequired(req.body, ["name", "email", "password"]);
    const cleanEmail = sanitizeString(email, 160).toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      throw new ApiError(400, "Please provide a valid email address");
    }
    if (String(password).length < 6) {
      throw new ApiError(400, "Password must be at least 6 characters long");
    }

    const normalizedRole = String(role).toUpperCase();
    if (!PUBLIC_REGISTRATION_ROLES.includes(normalizedRole)) {
      throw new ApiError(400, "Invalid registration role");
    }

    const existing = await User.findOne({
      $or: [{ email: cleanEmail }, { username: cleanEmail }]
    });
    if (existing) {
      throw new ApiError(409, "An account with this email already exists");
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const requiresApproval = normalizedRole === "DOCTOR" || normalizedRole === "NURSE";

    const user = await User.create({
      name: sanitizeString(name, 120),
      email: cleanEmail,
      username: cleanEmail,
      passwordHash,
      role: normalizedRole,
      phone: sanitizeString(phone, 30),
      status: requiresApproval ? "PENDING_APPROVAL" : "ACTIVE"
    });

    let profile = null;
    if (normalizedRole === "PATIENT") {
      profile = await Patient.create({
        userId: user._id,
        username: cleanEmail,
        name: user.name,
        age: Number(age) || 30,
        gender: gender || "Not Specified",
        phone: user.phone,
        bloodGroup: bloodGroup || "B+",
        address: sanitizeString(address, 250)
      });
    } else if (normalizedRole === "DOCTOR") {
      profile = await Doctor.create({
        userId: user._id,
        username: cleanEmail,
        email: cleanEmail,
        name: user.name,
        phone: user.phone,
        specialty: sanitizeString(specialty, 100) || "General Physician",
        qualification: sanitizeString(qualification, 120) || "MBBS",
        registrationNumber: sanitizeString(registrationNumber, 80),
        consultationFee: Number(consultationFee) || 500,
        address: sanitizeString(address, 250),
        isVerified: false
      });
    } else if (normalizedRole === "NURSE") {
      profile = await Nurse.create({
        userId: user._id,
        email: cleanEmail,
        name: user.name,
        phone: user.phone,
        licenseNumber: sanitizeString(licenseNumber, 80),
        department: sanitizeString(department, 120) || "Care Coordination",
        isVerified: false
      });
    } else if (normalizedRole === "FAMILY_MEMBER" && patientEmail) {
      const targetUser = await User.findOne({
        email: sanitizeString(patientEmail, 160).toLowerCase(),
        role: "PATIENT"
      });
      if (targetUser) {
        const targetPatient = await Patient.findOne({ userId: targetUser._id });
        if (targetPatient) {
          await FamilyRelationship.create({
            patientId: targetPatient._id,
            familyUserId: user._id,
            relationship: sanitizeString(relationship, 60) || "Caregiver",
            consentStatus: "PENDING"
          });
          await createNotification({
            recipientUserId: targetUser._id,
            patientId: targetPatient._id,
            type: "CONSENT_UPDATED",
            title: "Family Access Request",
            message: `${user.name} (${relationship || "Caregiver"}) requested caregiver access to your MediBridge profile.`,
            priority: "HIGH",
            relatedEntityType: "FamilyRelationship",
            relatedEntityId: user._id.toString()
          });
        }
      }
    }

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      actorEmail: user.email,
      action: "USER_REGISTERED",
      resourceType: "User",
      resourceId: user._id,
      patientId: normalizedRole === "PATIENT" && profile ? profile._id : null,
      ipAddress: req.ip,
      details: { requiresApproval }
    });

    if (requiresApproval) {
      return sendSuccess(
        res,
        { user: sanitizeUserResponse(user), profile, requiresApproval: true },
        "Account registered and pending administrator verification.",
        201
      );
    }

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);

    return sendSuccess(
      res,
      {
        accessToken,
        refreshToken,
        user: sanitizeUserResponse(user),
        profile
      },
      "Registration successful",
      201
    );
  } catch (err) {
    next(err);
  }
};

exports.login = async (req, res, next) => {
  try {
    const identifier = sanitizeString(req.body.email || req.body.username, 160).toLowerCase();
    const { password } = req.body;

    if (!identifier || !password) {
      throw new ApiError(400, "Email/username and password are required");
    }

    const user = await User.findOne({
      $or: [{ email: identifier }, { username: identifier }]
    }).select("+passwordHash");

    if (!user) {
      throw new ApiError(401, "Invalid email or password");
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      await recordAudit({
        actorUserId: user._id,
        actorRole: user.role,
        actorEmail: user.email,
        action: "LOGIN_FAILED",
        resourceType: "User",
        resourceId: user._id,
        status: "FAILURE",
        ipAddress: req.ip
      });
      throw new ApiError(401, "Invalid email or password");
    }

    if (user.status !== "ACTIVE") {
      throw new ApiError(
        403,
        user.status === "PENDING_APPROVAL"
          ? "Your account is awaiting administrator verification"
          : "Your account has been suspended. Contact support."
      );
    }

    user.lastLoginAt = new Date();
    await user.save();

    const authCtx = await resolveAuthContext({
      sub: user._id.toString(),
      role: user.role,
      tv: user.tokenVersion
    });

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      actorEmail: user.email,
      action: "LOGIN_SUCCESS",
      resourceType: "User",
      resourceId: user._id,
      patientId: user.role === "PATIENT" ? authCtx.profileId : null,
      ipAddress: req.ip
    });

    return sendSuccess(
      res,
      {
        accessToken,
        refreshToken,
        user: sanitizeUserResponse(user),
        profile: authCtx.profile
      },
      "Login successful"
    );
  } catch (err) {
    next(err);
  }
};

exports.refreshToken = async (req, res, next) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      throw new ApiError(400, "Refresh token is required");
    }

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET);
    } catch (err) {
      throw new ApiError(401, "Invalid or expired refresh token");
    }

    if (decoded.type !== "refresh") {
      throw new ApiError(401, "Invalid token type");
    }

    const authCtx = await resolveAuthContext(decoded);
    const newAccessToken = signAccessToken(authCtx.user);
    const newRefreshToken = signRefreshToken(authCtx.user);

    return sendSuccess(
      res,
      {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        user: sanitizeUserResponse(authCtx.user),
        profile: authCtx.profile
      },
      "Session refreshed"
    );
  } catch (err) {
    next(err);
  }
};

exports.logout = async (req, res, next) => {
  try {
    await User.findByIdAndUpdate(req.auth.userId, { $inc: { tokenVersion: 1 } });
    await recordAudit({
      actorUserId: req.auth.userId,
      actorRole: req.auth.role,
      actorEmail: req.auth.user.email,
      action: "LOGOUT",
      resourceType: "User",
      resourceId: req.auth.userId,
      ipAddress: req.ip
    });
    return sendSuccess(res, null, "Logged out successfully");
  } catch (err) {
    next(err);
  }
};

exports.getMe = async (req, res, next) => {
  try {
    return sendSuccess(res, {
      user: sanitizeUserResponse(req.auth.user),
      profile: req.auth.profile
    });
  } catch (err) {
    next(err);
  }
};

exports.updateProfile = async (req, res, next) => {
  try {
    const { name, phone, notificationPreferences, ...profileUpdates } = req.body;
    const user = req.auth.user;

    if (name) user.name = sanitizeString(name, 120);
    if (phone !== undefined) user.phone = sanitizeString(phone, 30);
    if (notificationPreferences && typeof notificationPreferences === "object") {
      user.notificationPreferences = {
        ...user.notificationPreferences,
        ...notificationPreferences
      };
    }
    await user.save();

    let updatedProfile = req.auth.profile;
    if (user.role === "PATIENT" && req.auth.profileId) {
      const allowed = {};
      if (name) allowed.name = user.name;
      if (phone !== undefined) allowed.phone = user.phone;
      if (profileUpdates.age !== undefined) allowed.age = Number(profileUpdates.age);
      if (profileUpdates.gender) allowed.gender = profileUpdates.gender;
      if (profileUpdates.bloodGroup) allowed.bloodGroup = profileUpdates.bloodGroup;
      if (profileUpdates.address !== undefined) allowed.address = sanitizeString(profileUpdates.address, 250);
      if (Array.isArray(profileUpdates.allergies)) allowed.allergies = profileUpdates.allergies;
      if (Array.isArray(profileUpdates.medicalHistory)) allowed.medicalHistory = profileUpdates.medicalHistory;
      if (profileUpdates.importantHealthInfo !== undefined) {
        allowed.importantHealthInfo = sanitizeString(profileUpdates.importantHealthInfo, 1000);
      }
      if (profileUpdates.emergencyContact && typeof profileUpdates.emergencyContact === "object") {
        allowed.emergencyContact = {
          name: sanitizeString(profileUpdates.emergencyContact.name, 100),
          relationship: sanitizeString(profileUpdates.emergencyContact.relationship, 60),
          phone: sanitizeString(profileUpdates.emergencyContact.phone, 30)
        };
      }
      updatedProfile = await Patient.findByIdAndUpdate(
        req.auth.profileId,
        { $set: allowed },
        { new: true, runValidators: true }
      );
    } else if (user.role === "DOCTOR" && req.auth.profileId) {
      const allowed = {};
      if (name) allowed.name = user.name;
      if (phone !== undefined) allowed.phone = user.phone;
      if (profileUpdates.specialty) allowed.specialty = sanitizeString(profileUpdates.specialty, 100);
      if (profileUpdates.address !== undefined) allowed.address = sanitizeString(profileUpdates.address, 250);
      if (profileUpdates.consultationFee !== undefined) allowed.consultationFee = Number(profileUpdates.consultationFee);
      if (profileUpdates.availableHours) allowed.availableHours = sanitizeString(profileUpdates.availableHours, 100);
      if (Array.isArray(profileUpdates.availableDays)) allowed.availableDays = profileUpdates.availableDays;
      if (profileUpdates.bio !== undefined) allowed.bio = sanitizeString(profileUpdates.bio, 500);
      updatedProfile = await Doctor.findByIdAndUpdate(
        req.auth.profileId,
        { $set: allowed },
        { new: true, runValidators: true }
      );
    } else if (user.role === "NURSE" && req.auth.profileId) {
      const allowed = {};
      if (name) allowed.name = user.name;
      if (phone !== undefined) allowed.phone = user.phone;
      if (profileUpdates.department) allowed.department = sanitizeString(profileUpdates.department, 120);
      if (profileUpdates.shift) allowed.shift = sanitizeString(profileUpdates.shift, 100);
      updatedProfile = await Nurse.findByIdAndUpdate(
        req.auth.profileId,
        { $set: allowed },
        { new: true, runValidators: true }
      );
    }

    return sendSuccess(
      res,
      { user: sanitizeUserResponse(user), profile: updatedProfile },
      "Profile updated successfully"
    );
  } catch (err) {
    next(err);
  }
};

exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    assertRequired(req.body, ["currentPassword", "newPassword"]);
    if (String(newPassword).length < 6) {
      throw new ApiError(400, "New password must be at least 6 characters");
    }

    const user = await User.findById(req.auth.userId).select("+passwordHash");
    const ok = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!ok) {
      throw new ApiError(400, "Current password is incorrect");
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.tokenVersion += 1;
    await user.save();

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      actorEmail: user.email,
      action: "PASSWORD_CHANGED",
      resourceType: "User",
      resourceId: user._id,
      ipAddress: req.ip
    });

    return sendSuccess(res, { accessToken, refreshToken }, "Password changed successfully");
  } catch (err) {
    next(err);
  }
};

exports.requestPasswordReset = async (req, res, next) => {
  try {
    const email = sanitizeString(req.body.email, 160).toLowerCase();
    if (!email || !isValidEmail(email)) {
      throw new ApiError(400, "Valid email address is required");
    }

    const user = await User.findOne({ email });
    let devResetToken = null;

    if (user) {
      const rawToken = crypto.randomBytes(24).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      user.passwordResetTokenHash = tokenHash;
      user.passwordResetExpires = new Date(Date.now() + 15 * 60 * 1000);
      await user.save();

      if (env.NODE_ENV !== "production") {
        devResetToken = rawToken;
      }

      await recordAudit({
        actorUserId: user._id,
        actorRole: user.role,
        actorEmail: user.email,
        action: "PASSWORD_RESET_REQUESTED",
        resourceType: "User",
        resourceId: user._id,
        ipAddress: req.ip
      });
    }

    return sendSuccess(
      res,
      devResetToken ? { devResetToken } : null,
      "If an account exists for that email, a password reset token has been generated."
    );
  } catch (err) {
    next(err);
  }
};

exports.resetPassword = async (req, res, next) => {
  try {
    const { token, newPassword } = req.body;
    assertRequired(req.body, ["token", "newPassword"]);
    if (String(newPassword).length < 6) {
      throw new ApiError(400, "Password must be at least 6 characters");
    }

    const tokenHash = crypto.createHash("sha256").update(String(token)).digest("hex");
    const user = await User.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpires: { $gt: new Date() }
    }).select("+passwordHash +passwordResetTokenHash +passwordResetExpires");

    if (!user) {
      throw new ApiError(400, "Invalid or expired password reset token");
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpires = undefined;
    user.tokenVersion += 1;
    await user.save();

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      actorEmail: user.email,
      action: "PASSWORD_RESET_COMPLETED",
      resourceType: "User",
      resourceId: user._id,
      ipAddress: req.ip
    });

    return sendSuccess(res, null, "Password reset successful. Please sign in.");
  } catch (err) {
    next(err);
  }
};
