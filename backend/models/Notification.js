const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
  {
    recipientUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      index: true
    },
    type: {
      type: String,
      enum: [
        "APPOINTMENT_BOOKED",
        "APPOINTMENT_APPROVED",
        "APPOINTMENT_REJECTED",
        "APPOINTMENT_RESCHEDULED",
        "APPOINTMENT_COMPLETED",
        "APPOINTMENT_CANCELLED",
        "PRESCRIPTION_CREATED",
        "MEDICATION_REMINDER",
        "MISSED_MEDICATION",
        "NURSE_CHECKIN_SCHEDULED",
        "FAMILY_ASSISTANCE_REQUESTED",
        "DOCTOR_UPDATE",
        "EMERGENCY_ASSISTANCE",
        "NEW_MESSAGE",
        "CONSENT_UPDATED"
      ],
      required: true,
      index: true
    },
    title: {
      type: String,
      required: true
    },
    message: {
      type: String,
      required: true
    },
    priority: {
      type: String,
      enum: ["NORMAL", "HIGH", "URGENT"],
      default: "NORMAL"
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true
    },
    readAt: {
      type: Date
    },
    relatedEntityType: {
      type: String,
      default: ""
    },
    relatedEntityId: {
      type: String,
      default: ""
    },
    deduplicationKey: {
      type: String,
      sparse: true
    }
  },
  { timestamps: true }
);

notificationSchema.index({ recipientUserId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipientUserId: 1, deduplicationKey: 1 }, { unique: true, sparse: true });

const Notification =
  mongoose.models.Notification || mongoose.model("Notification", notificationSchema);

module.exports = Notification;
