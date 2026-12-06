const express = require("express");
const router = express.Router();
const prescriptionController = require("../controllers/prescriptionController");
const { authenticate, authorizeRoles } = require("../middleware/authMiddleware");
const { uploadMedicalFile } = require("../middleware/uploadMiddleware");

router.use(authenticate);

router.post("/", authorizeRoles("DOCTOR"), prescriptionController.createPrescription);
router.post(
  "/upload",
  authorizeRoles("PATIENT", "DOCTOR"),
  uploadMedicalFile.single("file"),
  prescriptionController.uploadPrescriptionImage
);
router.get("/patient/:patientId", prescriptionController.getPatientPrescriptions);
router.get("/:id", prescriptionController.getPrescriptionById);

module.exports = router;
