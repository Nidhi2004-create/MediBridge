const mongoose = require("mongoose");

const familyContactLogSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    nurseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Nurse",
      required: true,
      index: true
    },
    familyRelationshipId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FamilyRelationship",
      required: true
    },
    familyUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    contactMethod: {
      type: String,
      enum: ["IN_APP_MESSAGE", "PHONE_CALL_LOGGED", "ASSISTANCE_REQUEST"],
      default: "ASSISTANCE_REQUEST"
    },
    subject: {
      type: String,
      required: true,
      trim: true
    },
    message: {
      type: String,
      required: true,
      trim: true
    },
    responseStatus: {
      type: String,
      enum: ["AWAITING_RESPONSE", "RESPONDED", "NO_RESPONSE", "ESCALATED_TO_DOCTOR"],
      default: "AWAITING_RESPONSE",
      index: true
    },
    familyResponseNote: {
      type: String,
      default: ""
    },
    respondedAt: {
      type: Date
    },
    escalatedToDoctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Doctor"
    },
    escalationNotes: {
      type: String,
      default: ""
    },
    escalatedAt: {
      type: Date
    }
  },
  { timestamps: true }
);

familyContactLogSchema.index({ patientId: 1, createdAt: -1 });

const FamilyContactLog =
  mongoose.models.FamilyContactLog ||
  mongoose.model("FamilyContactLog", familyContactLogSchema);

module.exports = FamilyContactLog;
