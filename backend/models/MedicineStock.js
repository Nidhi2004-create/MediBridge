const mongoose = require("mongoose");

const medicineStockSchema = new mongoose.Schema({
  patientId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Patient"
  },
  name: {
    type: String,
    required: true
  },
  quantity: {
    type: Number,
    required: true,
    default: 10
  },
  expiryDate: {
    type: String,
    required: true
  },
  dosage: {
    type: String,
    default: "As directed"
  },
  timing: {
    type: String,
    default: "Morning / Night"
  },
  instructions: {
    type: String,
    default: "Take after food"
  }
}, { timestamps: true });

module.exports = mongoose.model("MedicineStock", medicineStockSchema);
