const mongoose = require("mongoose");

const platformSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    value: { type: mongoose.Schema.Types.Mixed, required: true },
    description: { type: String, default: "" },
    updatedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User" }
  },
  { timestamps: true }
);

const PlatformSetting =
  mongoose.models.PlatformSetting || mongoose.model("PlatformSetting", platformSettingSchema);

module.exports = PlatformSetting;
