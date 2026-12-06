const mongoose = require("mongoose");

const emergencyActionSchema = new mongoose.Schema({
  status: {
    type: String,
    enum: ["Requested", "Acknowledged", "Contact Attempted", "Escalated", "Resolved"],
    required: true
  },
  actorUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  actorRole: {
    type: String,
    required: true
  },
  actorName: {
    type: String,
    default: ""
  },
  note: {
    type: String,
    default: ""
  },
  timestamp: {
    type: Date,
    default: Date.now
  }
});

const emergencyRequestSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    requestedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    requestedByRole: {
      type: String,
      required: true
    },
    severity: {
      type: String,
      enum: ["HIGH", "CRITICAL"],
      default: "HIGH"
    },
    reason: {
      type: String,
      required: true,
      trim: true
    },
    symptoms: {
      type: String,
      default: ""
    },
    locationNote: {
      type: String,
      default: ""
    },
    status: {
      type: String,
      enum: ["Requested", "Acknowledged", "Contact Attempted", "Escalated", "Resolved"],
      default: "Requested",
      index: true
    },
    acknowledgedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    },
    acknowledgedAt: {
      type: Date
    },
    resolvedAt: {
      type: Date
    },
    resolutionNotes: {
      type: String,
      default: ""
    },
    notifiedEmergencyContacts: [
      {
        name: String,
        relationship: String,
        channel: String,
        notifiedAt: Date
      }
    ],
    actionHistory: [emergencyActionSchema]
  },
  { timestamps: true }
);

emergencyRequestSchema.index({ patientId: 1, createdAt: -1 });

const EmergencyRequest =
  mongoose.models.EmergencyRequest ||
  mongoose.model("EmergencyRequest", emergencyRequestSchema);

module.exports = EmergencyRequest;
