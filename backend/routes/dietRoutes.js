const express = require("express");
const router = express.Router();
const { getDietPlan, toggleMeal, updateWater } = require("../controllers/dietController");
const { authenticate } = require("../middleware/authMiddleware");

router.get("/", authenticate, getDietPlan);
router.post("/toggle-meal", authenticate, toggleMeal);
router.post("/water", authenticate, updateWater);

module.exports = router;
