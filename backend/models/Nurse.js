const mongoose = require("mongoose");

const nurseSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true
    },
    name: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true },
    licenseNumber: { type: String, default: "" },
    department: { type: String, default: "Care Coordination & Chronic Care" },
    shift: { type: String, default: "Day Shift (08:00 AM - 06:00 PM)" },
    phone: { type: String, default: "" },
    specializations: {
      type: [String],
      default: ["Chronic Disease Management", "Medication Adherence", "Geriatric Care"]
    },
    isVerified: { type: Boolean, default: true, index: true }
  },
  { timestamps: true }
);

const Nurse = mongoose.models.Nurse || mongoose.model("Nurse", nurseSchema);
module.exports = Nurse;
