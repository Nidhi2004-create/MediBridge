const mongoose = require("mongoose");

const familyRelationshipSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    familyUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    relationship: {
      type: String,
      required: true,
      trim: true
    },
    consentStatus: {
      type: String,
      enum: ["PENDING", "ACTIVE", "REVOKED"],
      default: "PENDING",
      index: true
    },
    permissions: {
      medicalHistory: { type: Boolean, default: false },
      prescriptions: { type: Boolean, default: true },
      medications: { type: Boolean, default: true },
      appointments: { type: Boolean, default: true },
      careUpdates: { type: Boolean, default: true },
      emergencyContacts: { type: Boolean, default: true }
    },
    isEmergencyContact: { type: Boolean, default: false },
    grantedAt: { type: Date },
    revokedAt: { type: Date },
    revokedReason: { type: String, default: "" }
  },
  { timestamps: true }
);

familyRelationshipSchema.index({ patientId: 1, familyUserId: 1 }, { unique: true });

const FamilyRelationship =
  mongoose.models.FamilyRelationship ||
  mongoose.model("FamilyRelationship", familyRelationshipSchema);

module.exports = FamilyRelationship;
