const express = require("express");
const router = express.Router();
const emergencyController = require("../controllers/emergencyController");
const { authenticate, authorizeRoles } = require("../middleware/authMiddleware");

router.use(authenticate);

router.post("/", authorizeRoles("PATIENT", "FAMILY_MEMBER"), emergencyController.createEmergencyRequest);
router.get("/", emergencyController.getMyEmergencies);
router.patch("/:id/status", authorizeRoles("NURSE", "DOCTOR"), emergencyController.updateEmergencyStatus);

module.exports = router;
