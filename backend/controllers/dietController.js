const DietPlan = require("../models/DietPlan");
const { verifyPatientAccess } = require("../middleware/accessControl");
const { sendSuccess } = require("../utils/response");
const ApiError = require("../utils/ApiError");

const defaultDiabeticMeals = [
  { slot: "Breakfast", time: "08:30 AM", name: "Steel-Cut Oats with Flaxseeds & Walnuts, Green Tea", calories: 340, proteinG: 14, carbsG: 45, consumed: false },
  { slot: "Mid-Morning", time: "11:00 AM", name: "1 Fresh Green Apple + 5 Soaked Almonds", calories: 120, proteinG: 3, carbsG: 22, consumed: false },
  { slot: "Lunch", time: "01:30 PM", name: "2 Multigrain Rotis, Moong Dal, Sauteed Spinach, Cucumber Salad", calories: 450, proteinG: 18, carbsG: 62, consumed: false },
  { slot: "Evening Snack", time: "05:00 PM", name: "Roasted Makhana & Sugar-free Lemon Mint Water", calories: 110, proteinG: 4, carbsG: 18, consumed: false },
  { slot: "Dinner", time: "08:00 PM", name: "Vegetable Quinoa Soup with Steamed Broccoli & Paneer", calories: 360, proteinG: 16, carbsG: 40, consumed: false }
];

exports.getDietPlan = async (req, res, next) => {
  try {
    const targetPatientId =
      req.auth.role === "PATIENT" ? req.auth.profileId : req.query.patientId;
    if (!targetPatientId) {
      throw new ApiError(400, "patientId is required");
    }

    const { patient } = await verifyPatientAccess(req.auth, targetPatientId, "careUpdates");

    let plan = await DietPlan.findOne({ patientId: patient._id }).sort({ updatedAt: -1 });
    if (!plan) {
      plan = await DietPlan.create({
        patientId: patient._id,
        patientName: patient.name,
        planName: "Balanced Clinical Nutrition Plan",
        targetCalories: 1800,
        targetWaterGlasses: 8,
        waterDrank: 0,
        meals: defaultDiabeticMeals,
        restrictions: ["Refined Sugar", "Excess Sodium (<2g/day)"],
        notes: "Balanced clinical meal guidance."
      });
    }

    return sendSuccess(res, { plan });
  } catch (err) {
    next(err);
  }
};

exports.toggleMeal = async (req, res, next) => {
  try {
    const { mealId, planId, consumed } = req.body;
    const plan = await DietPlan.findById(planId);
    if (!plan) throw new ApiError(404, "Diet plan not found");

    await verifyPatientAccess(req.auth, plan.patientId, "careUpdates");

    const meal = plan.meals.id(mealId);
    if (!meal) throw new ApiError(404, "Meal item not found");

    meal.consumed = consumed !== undefined ? Boolean(consumed) : !meal.consumed;
    meal.consumedAt = meal.consumed ? new Date() : null;
    await plan.save();

    return sendSuccess(res, { plan }, `Meal marked as ${meal.consumed ? "consumed" : "pending"}`);
  } catch (err) {
    next(err);
  }
};

exports.updateWater = async (req, res, next) => {
  try {
    const { delta, amount, planId } = req.body;
    const plan = await DietPlan.findById(planId);
    if (!plan) throw new ApiError(404, "Diet plan not found");

    await verifyPatientAccess(req.auth, plan.patientId, "careUpdates");

    if (amount !== undefined) {
      plan.waterDrank = Math.max(0, Math.min(plan.targetWaterGlasses + 4, Number(amount)));
    } else if (delta !== undefined) {
      plan.waterDrank = Math.max(
        0,
        Math.min(plan.targetWaterGlasses + 4, plan.waterDrank + Number(delta))
      );
    }

    await plan.save();
    return sendSuccess(
      res,
      { waterDrank: plan.waterDrank, target: plan.targetWaterGlasses, plan },
      "Hydration updated"
    );
  } catch (err) {
    next(err);
  }
};
