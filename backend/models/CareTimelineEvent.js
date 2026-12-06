const mongoose = require("mongoose");

const careTimelineEventSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    eventType: {
      type: String,
      required: true,
      index: true
    },
    title: {
      type: String,
      required: true
    },
    description: {
      type: String,
      required: true
    },
    initiatingUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    initiatingRole: {
      type: String,
      required: true
    },
    initiatingName: {
      type: String,
      default: ""
    },
    relevantRecipients: [
      {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        role: String
      }
    ],
    visibilityCategory: {
      type: String,
      enum: ["CLINICAL", "MEDICATION", "APPOINTMENT", "CARE_UPDATE", "EMERGENCY", "FAMILY_CONTACT"],
      default: "CARE_UPDATE"
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    deduplicationKey: {
      type: String,
      sparse: true,
      index: true
    }
  },
  { timestamps: true }
);

careTimelineEventSchema.index({ patientId: 1, createdAt: -1 });

const CareTimelineEvent =
  mongoose.models.CareTimelineEvent ||
  mongoose.model("CareTimelineEvent", careTimelineEventSchema);

module.exports = CareTimelineEvent;
