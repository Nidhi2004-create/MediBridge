const express = require("express");
const router = express.Router();
const analyticsController = require("../controllers/analyticsController");
const { authenticate } = require("../middleware/authMiddleware");

router.get("/role", authenticate, analyticsController.getRoleAnalytics);

module.exports = router;
