const mongoose = require("mongoose");

const prescribedMedSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  dosage: { type: String, required: true, trim: true },
  frequency: { type: String, required: true, trim: true }, // e.g., "Twice daily (1-0-1)"
  scheduleTimes: {
    type: [String],
    default: ["08:00", "20:00"]
  },
  timing: { type: String, default: "After meals" },
  durationDays: { type: Number, default: 30, min: 1, max: 365 },
  duration: { type: String, default: "30 days" },
  instructions: { type: String, default: "Take as prescribed with water" }
});

const prescriptionSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    patientName: {
      type: String,
      required: true
    },
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Doctor",
      required: true,
      index: true
    },
    doctorName: {
      type: String,
      required: true
    },
    appointmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Appointment"
    },
    prescriptionDate: {
      type: Date,
      default: Date.now,
      index: true
    },
    followUpDate: {
      type: Date
    },
    diagnosis: {
      type: String,
      required: true,
      trim: true
    },
    medications: {
      type: [prescribedMedSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: "At least one medication is required in a prescription"
      }
    },
    notes: {
      type: String,
      default: ""
    },
    status: {
      type: String,
      enum: ["Active", "Completed", "Cancelled"],
      default: "Active"
    },
    fileUrl: {
      type: String,
      default: ""
    },
    originalFilename: {
      type: String,
      default: ""
    },
    sourceType: {
      type: String,
      enum: ["DIGITAL_DOCTOR", "PATIENT_UPLOAD"],
      default: "DIGITAL_DOCTOR"
    }
  },
  { timestamps: true }
);

prescriptionSchema.index({ patientId: 1, prescriptionDate: -1 });
prescriptionSchema.index({ doctorId: 1, prescriptionDate: -1 });

const Prescription =
  mongoose.models.Prescription || mongoose.model("Prescription", prescriptionSchema);

module.exports = Prescription;
