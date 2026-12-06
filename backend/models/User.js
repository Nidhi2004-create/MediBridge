const mongoose = require("mongoose");

const ROLES = ["PATIENT", "DOCTOR", "NURSE", "FAMILY_MEMBER", "ADMIN"];
const ACCOUNT_STATUSES = ["ACTIVE", "PENDING_APPROVAL", "SUSPENDED"];

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },
    username: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true
    },
    passwordHash: {
      type: String,
      required: true,
      select: false
    },
    role: {
      type: String,
      enum: ROLES,
      required: true,
      index: true
    },
    phone: {
      type: String,
      trim: true,
      default: ""
    },
    status: {
      type: String,
      enum: ACCOUNT_STATUSES,
      default: "ACTIVE",
      index: true
    },
    tokenVersion: {
      type: Number,
      default: 0
    },
    passwordResetTokenHash: {
      type: String,
      select: false
    },
    passwordResetExpires: {
      type: Date,
      select: false
    },
    notificationPreferences: {
      inApp: { type: Boolean, default: true },
      medicationReminders: { type: Boolean, default: true },
      appointmentUpdates: { type: Boolean, default: true },
      missedDoseAlerts: { type: Boolean, default: true },
      careMessages: { type: Boolean, default: true },
      emergencyAlerts: { type: Boolean, default: true }
    },
    lastLoginAt: {
      type: Date
    }
  },
  { timestamps: true }
);

userSchema.index({ role: 1, status: 1 });

const User = mongoose.models.User || mongoose.model("User", userSchema);
module.exports = User;
module.exports.ROLES = ROLES;
module.exports.ACCOUNT_STATUSES = ACCOUNT_STATUSES;
