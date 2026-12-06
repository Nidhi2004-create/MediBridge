const mongoose = require("mongoose");

const medicationSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    prescriptionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Prescription",
      required: true,
      index: true
    },
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Doctor",
      required: true
    },
    doctorName: {
      type: String,
      default: ""
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    dosage: {
      type: String,
      required: true,
      trim: true
    },
    frequency: {
      type: String,
      required: true,
      trim: true
    },
    scheduleTimes: {
      type: [String],
      required: true,
      default: ["08:00"]
    },
    timing: {
      type: String,
      default: "After meals"
    },
    durationDays: {
      type: Number,
      default: 30,
      min: 1
    },
    startDate: {
      type: Date,
      required: true,
      index: true
    },
    endDate: {
      type: Date,
      required: true,
      index: true
    },
    specialInstructions: {
      type: String,
      default: ""
    },
    status: {
      type: String,
      enum: ["Active", "Completed", "Discontinued"],
      default: "Active",
      index: true
    }
  },
  { timestamps: true }
);

medicationSchema.index({ patientId: 1, status: 1, startDate: 1, endDate: 1 });

const Medication =
  mongoose.models.Medication || mongoose.model("Medication", medicationSchema);

module.exports = Medication;
