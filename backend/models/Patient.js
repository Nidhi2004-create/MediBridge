const mongoose = require("mongoose");

const patientSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      unique: true,
      sparse: true
    },
    username: { type: String, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true },
    age: { type: Number, min: 0, max: 130, default: 30 },
    gender: {
      type: String,
      enum: ["Male", "Female", "Other", "Not Specified"],
      default: "Not Specified"
    },
    phone: { type: String, default: "" },
    bloodGroup: {
      type: String,
      enum: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "Unknown"],
      default: "B+"
    },
    address: { type: String, default: "" },
    allergies: [{ type: String, trim: true }],
    medicalHistory: [{ type: String, trim: true }],
    importantHealthInfo: { type: String, default: "" },
    emergencyContact: {
      name: { type: String, default: "" },
      relationship: { type: String, default: "" },
      phone: { type: String, default: "" }
    },
    primaryDoctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Doctor",
      index: true
    },
    authorizedDoctorIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Doctor"
      }
    ],
    assignedNurseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Nurse",
      index: true
    },
    carePriority: {
      type: String,
      enum: ["LOW", "ROUTINE", "MODERATE", "HIGH", "CRITICAL"],
      default: "ROUTINE"
    },
    vitals: {
      bloodPressure: { type: String, default: "120/80 mmHg" },
      bloodSugar: { type: String, default: "95 mg/dL" },
      heartRate: { type: String, default: "72 bpm" },
      weight: { type: String, default: "68 kg" },
      spo2: { type: String, default: "98%" },
      temperature: { type: String, default: "98.4 °F" },
      lastUpdated: { type: Date, default: Date.now }
    },
    vitalsHistory: [
      {
        bloodPressure: String,
        bloodSugar: String,
        heartRate: String,
        weight: String,
        spo2: String,
        recordedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        recordedByRole: String,
        recordedAt: { type: Date, default: Date.now }
      }
    ],
    lastCheckInAt: { type: Date },
    nextFollowUpAt: { type: Date }
  },
  { timestamps: true }
);

patientSchema.index({ name: 1 });
patientSchema.index({ primaryDoctorId: 1, assignedNurseId: 1 });

const Patient = mongoose.models.Patient || mongoose.model("Patient", patientSchema);
module.exports = Patient;
