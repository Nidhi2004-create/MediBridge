const mongoose = require("mongoose");

const medicationLogSchema = new mongoose.Schema(
  {
    medicationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Medication",
      required: true,
      index: true
    },
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    prescriptionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Prescription"
    },
    scheduledDate: {
      type: String,
      required: true,
      index: true
    }, // YYYY-MM-DD
    scheduledTime: {
      type: String,
      required: true
    }, // HH:mm
    status: {
      type: String,
      enum: ["Upcoming", "Due", "Taken", "Missed", "Skipped", "Discontinued"],
      required: true,
      index: true
    },
    actionSource: {
      type: String,
      enum: ["PATIENT_CONFIRMED", "FAMILY_REPORTED", "NURSE_RECORDED", "SYSTEM_FLAGGED"],
      required: true
    },
    attributionLabel: {
      type: String,
      enum: ["Patient confirmed", "Family reported", "Nurse recorded", "System flagged"],
      required: true
    },
    recordedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    recordedByRole: {
      type: String,
      required: true
    },
    notes: {
      type: String,
      default: ""
    },
    recordedAt: {
      type: Date,
      default: Date.now,
      immutable: true
    }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// Prevent mutating immutable logs; multiple status events over time form an immutable audit trail
medicationLogSchema.index({ patientId: 1, scheduledDate: 1, medicationId: 1, scheduledTime: 1 });
medicationLogSchema.index({ medicationId: 1, createdAt: -1 });

const MedicationLog =
  mongoose.models.MedicationLog || mongoose.model("MedicationLog", medicationLogSchema);

module.exports = MedicationLog;
