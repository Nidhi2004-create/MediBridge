const mongoose = require("mongoose");

const patientCheckInSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    nurseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Nurse",
      required: true,
      index: true
    },
    checkInDate: {
      type: Date,
      default: Date.now,
      index: true
    },
    patientStatus: {
      type: String,
      enum: ["STABLE", "NEEDS_ATTENTION", "CRITICAL"],
      required: true
    },
    symptomsReported: {
      type: String,
      default: ""
    },
    generalWellBeing: {
      type: String,
      enum: ["GOOD", "FAIR", "POOR", "DISTRESSED"],
      default: "GOOD"
    },
    medicationAdherenceStatus: {
      type: String,
      enum: ["ALL_TAKEN", "PARTIAL", "MISSED_DOSE", "ASSISTED"],
      default: "ALL_TAKEN"
    },
    additionalConcerns: {
      type: String,
      default: ""
    },
    nurseObservations: {
      type: String,
      required: true
    },
    followUpRequired: {
      type: Boolean,
      default: false
    },
    nextFollowUpDate: {
      type: Date
    },
    contactFamilyRequired: {
      type: Boolean,
      default: false
    },
    familyContacted: {
      type: Boolean,
      default: false
    },
    familyContactNotes: {
      type: String,
      default: ""
    },
    notifyDoctorRequired: {
      type: Boolean,
      default: false
    },
    doctorNotified: {
      type: Boolean,
      default: false
    },
    doctorEscalationNotes: {
      type: String,
      default: ""
    }
  },
  { timestamps: true }
);

patientCheckInSchema.index({ patientId: 1, checkInDate: -1 });

const PatientCheckIn =
  mongoose.models.PatientCheckIn || mongoose.model("PatientCheckIn", patientCheckInSchema);

module.exports = PatientCheckIn;
