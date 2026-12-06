const express = require("express");
const router = express.Router();
const careController = require("../controllers/careController");
const { authenticate } = require("../middleware/authMiddleware");

router.use(authenticate);
router.get("/timeline/:patientId", careController.getPatientTimeline);

module.exports = router;
