const mongoose = require("mongoose");

const appointmentSchema = new mongoose.Schema(
  {
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Doctor",
      required: true,
      index: true
    },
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
    patientEmail: {
      type: String,
      default: ""
    },
    patientPhone: {
      type: String,
      default: ""
    },
    date: {
      type: String,
      required: true,
      index: true
    }, // YYYY-MM-DD
    time: {
      type: String,
      default: "10:00 AM"
    },
    reason: {
      type: String,
      required: true,
      trim: true
    },
    type: {
      type: String,
      enum: ["In-Person", "Online Video", "Audio Consult", "Follow-Up"],
      default: "In-Person"
    },
    status: {
      type: String,
      default: "Pending",
      enum: ["Pending", "Approved", "Rejected", "Completed", "Cancelled", "Rescheduled"],
      index: true
    },
    fee: {
      type: Number,
      default: 500
    },
    notes: {
      type: String,
      default: ""
    },
    consultationNotes: {
      type: String,
      default: ""
    },
    rejectionReason: {
      type: String,
      default: ""
    },
    cancellationReason: {
      type: String,
      default: ""
    },
    rescheduledFrom: {
      date: String,
      time: String
    },
    bookedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    }
  },
  { timestamps: true }
);

appointmentSchema.index({ doctorId: 1, date: 1, status: 1 });
appointmentSchema.index({ patientId: 1, date: -1 });

const Appointment =
  mongoose.models.Appointment || mongoose.model("Appointment", appointmentSchema);

module.exports = Appointment;
