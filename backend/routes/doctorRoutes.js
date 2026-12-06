const express = require("express");
const router = express.Router();
const doctorController = require("../controllers/doctorController");
const { authenticate, authorizeRoles } = require("../middleware/authMiddleware");

// Public verified specialist browsing
router.get("/", doctorController.listPublicDoctors);
router.get("/me/overview", authenticate, authorizeRoles("DOCTOR"), doctorController.getMyOverview);
router.get("/me/patients", authenticate, authorizeRoles("DOCTOR"), doctorController.getMyPatients);
router.post(
  "/patients/:patientId/clinical-notes",
  authenticate,
  authorizeRoles("DOCTOR"),
  doctorController.addClinicalNote
);
router.get("/:id", doctorController.getPublicDoctorById);

module.exports = router;
