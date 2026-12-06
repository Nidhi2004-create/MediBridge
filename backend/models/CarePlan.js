const mongoose = require("mongoose");

const carePlanSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Doctor",
      required: true
    },
    nurseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Nurse",
      index: true
    },
    prescriptionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Prescription"
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    goals: [{ type: String, trim: true }],
    monitoringFrequency: {
      type: String,
      default: "Daily check-in & medication adherence tracking"
    },
    escalationThresholdMinutes: {
      type: Number,
      default: 45
    },
    instructions: {
      type: String,
      default: ""
    },
    status: {
      type: String,
      enum: ["ACTIVE", "PAUSED", "COMPLETED"],
      default: "ACTIVE",
      index: true
    }
  },
  { timestamps: true }
);

const CarePlan = mongoose.models.CarePlan || mongoose.model("CarePlan", carePlanSchema);
module.exports = CarePlan;
