const mongoose = require("mongoose");

const conversationSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    channelType: {
      type: String,
      enum: ["PATIENT_DOCTOR", "PATIENT_NURSE", "NURSE_FAMILY", "NURSE_DOCTOR", "CARE_TEAM"],
      required: true,
      index: true
    },
    title: {
      type: String,
      required: true
    },
    participants: [
      {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        role: { type: String, required: true },
        name: { type: String, default: "" }
      }
    ],
    lastMessageAt: {
      type: Date,
      default: Date.now,
      index: true
    },
    lastMessagePreview: {
      type: String,
      default: ""
    }
  },
  { timestamps: true }
);

conversationSchema.index({ "participants.userId": 1, lastMessageAt: -1 });
conversationSchema.index({ patientId: 1, channelType: 1 });

const Conversation =
  mongoose.models.Conversation || mongoose.model("Conversation", conversationSchema);

module.exports = Conversation;
