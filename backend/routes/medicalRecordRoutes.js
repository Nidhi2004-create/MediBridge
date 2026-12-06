const express = require("express");
const router = express.Router();
const medicalRecordController = require("../controllers/medicalRecordController");
const { authenticate, authorizeRoles } = require("../middleware/authMiddleware");
const { uploadMedicalFile } = require("../middleware/uploadMiddleware");

router.use(authenticate);

router.post(
  "/",
  authorizeRoles("PATIENT", "DOCTOR", "NURSE"),
  uploadMedicalFile.single("file"),
  medicalRecordController.uploadMedicalRecord
);
router.get("/patient/:patientId", medicalRecordController.getPatientMedicalRecords);
router.get("/:recordId/file", medicalRecordController.downloadMedicalRecordFile);

module.exports = router;
