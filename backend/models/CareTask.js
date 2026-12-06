const mongoose = require("mongoose");

const careTaskSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    carePlanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CarePlan"
    },
    assignedNurseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Nurse",
      required: true,
      index: true
    },
    createdByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    description: {
      type: String,
      default: ""
    },
    taskType: {
      type: String,
      enum: [
        "CHECK_IN",
        "MISSED_DOSE_FOLLOWUP",
        "FAMILY_CONTACT",
        "DOCTOR_ESCALATION",
        "VITALS_REVIEW",
        "PRESCRIPTION_SCHEDULE_SETUP",
        "GENERAL"
      ],
      default: "GENERAL",
      index: true
    },
    priority: {
      type: String,
      enum: ["LOW", "MEDIUM", "HIGH", "URGENT"],
      default: "MEDIUM"
    },
    status: {
      type: String,
      enum: ["PENDING", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
      default: "PENDING",
      index: true
    },
    dueAt: {
      type: Date,
      default: Date.now,
      index: true
    },
    completedAt: {
      type: Date
    },
    completionNotes: {
      type: String,
      default: ""
    },
    relatedMedicationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Medication"
    },
    deduplicationKey: {
      type: String,
      sparse: true,
      index: true
    }
  },
  { timestamps: true }
);

careTaskSchema.index({ assignedNurseId: 1, status: 1, dueAt: 1 });

const CareTask = mongoose.models.CareTask || mongoose.model("CareTask", careTaskSchema);
module.exports = CareTask;
