const mongoose = require("mongoose");

const doctorSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      unique: true,
      sparse: true
    },
    name: { type: String, required: true, trim: true },
    username: { type: String, trim: true, lowercase: true },
    email: { type: String, trim: true, lowercase: true },
    specialty: { type: String, default: "General Physician", index: true },
    qualification: { type: String, default: "MBBS, MD" },
    registrationNumber: { type: String, default: "" },
    phone: { type: String, default: "" },
    address: { type: String, default: "" },
    experience: { type: String, default: "8+ years" },
    bio: { type: String, default: "" },
    consultationFee: { type: Number, default: 500, min: 0 },
    rating: { type: Number, default: 4.8, min: 0, max: 5 },
    availableDays: {
      type: [String],
      default: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
    },
    availableHours: {
      type: String,
      default: "09:00 AM - 05:00 PM"
    },
    availableSlots: {
      type: [String],
      default: ["09:30 AM", "10:00 AM", "11:30 AM", "02:00 PM", "04:30 PM"]
    },
    isVerified: { type: Boolean, default: true, index: true }
  },
  { timestamps: true }
);

doctorSchema.index({ name: 1, specialty: 1 });

const Doctor = mongoose.models.Doctor || mongoose.model("Doctor", doctorSchema);
module.exports = Doctor;
