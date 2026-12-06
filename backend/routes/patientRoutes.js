const express = require("express");
const router = express.Router();
const patientController = require("../controllers/patientController");
const { authenticate, authorizeRoles } = require("../middleware/authMiddleware");

router.use(authenticate);

router.get("/me/overview", authorizeRoles("PATIENT"), patientController.getMyOverview);
router.get("/:patientId", patientController.getPatientDetails);
router.put("/:patientId/medical-profile", patientController.updateMedicalProfile);
router.post("/:patientId/vitals", patientController.logVitals);
router.post("/:patientId/symptoms", authorizeRoles("PATIENT", "FAMILY_MEMBER"), patientController.reportSymptoms);

module.exports = router;
