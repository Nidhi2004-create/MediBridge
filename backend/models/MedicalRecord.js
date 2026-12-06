const mongoose = require("mongoose");

const medicalRecordSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    uploadedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    uploadedByRole: {
      type: String,
      required: true
    },
    category: {
      type: String,
      enum: [
        "LAB_REPORT",
        "PRESCRIPTION_UPLOAD",
        "MEDICAL_CERTIFICATE",
        "CONSULTATION_RECORD",
        "MEDICAL_HISTORY"
      ],
      required: true,
      index: true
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
    recordDate: {
      type: Date,
      default: Date.now,
      index: true
    },
    storedFilename: {
      type: String,
      default: ""
    },
    originalFilename: {
      type: String,
      default: ""
    },
    mimeType: {
      type: String,
      default: ""
    },
    fileSizeBytes: {
      type: Number,
      default: 0
    },
    visibility: {
      type: String,
      enum: ["CARE_TEAM", "DOCTOR_ONLY", "PATIENT_AND_FAMILY"],
      default: "CARE_TEAM"
    },
    clinicalNotes: {
      type: String,
      default: ""
    },
    verifiedByDoctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Doctor"
    }
  },
  { timestamps: true }
);

medicalRecordSchema.index({ patientId: 1, createdAt: -1 });

const MedicalRecord =
  mongoose.models.MedicalRecord || mongoose.model("MedicalRecord", medicalRecordSchema);

module.exports = MedicalRecord;
