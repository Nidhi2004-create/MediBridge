const mongoose = require("mongoose");

const mealItemSchema = new mongoose.Schema({
  slot: { type: String, required: true }, // e.g., 'Breakfast', 'Mid-Morning', 'Lunch', 'Evening Snack', 'Dinner'
  time: { type: String, default: "08:00 AM" },
  name: { type: String, required: true },
  calories: { type: Number, default: 250 },
  proteinG: { type: Number, default: 10 },
  carbsG: { type: Number, default: 30 },
  consumed: { type: Boolean, default: false },
  consumedAt: { type: Date }
});

const dietPlanSchema = new mongoose.Schema({
  patientId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Patient"
  },
  patientName: {
    type: String,
    default: "Aarav Patel"
  },
  planName: {
    type: String,
    default: "Diabetic Glycemic & Cardio Balance"
  },
  targetCalories: {
    type: Number,
    default: 1800
  },
  targetWaterGlasses: {
    type: Number,
    default: 8
  },
  waterDrank: {
    type: Number,
    default: 6
  },
  meals: [mealItemSchema],
  restrictions: [{ type: String }],
  notes: {
    type: String,
    default: "Low glycemic index, rich in dietary fiber, low sodium (<2g/day)."
  }
}, { timestamps: true });

const DietPlan = mongoose.models.DietPlan || mongoose.model("DietPlan", dietPlanSchema);
module.exports = DietPlan;
