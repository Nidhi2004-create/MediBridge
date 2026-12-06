const express = require("express");
const router = express.Router();
const medicationController = require("../controllers/medicationController");
const { authenticate, authorizeRoles } = require("../middleware/authMiddleware");

router.use(authenticate);

router.get("/patient/:patientId/schedule", medicationController.getPatientSchedule);
router.get("/patient/:patientId/history", medicationController.getMedicationHistory);
router.post(
  "/:medicationId/log",
  authorizeRoles("PATIENT", "FAMILY_MEMBER", "NURSE"),
  medicationController.logMedicationDose
);

module.exports = router;
