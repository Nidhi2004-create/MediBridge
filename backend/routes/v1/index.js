const express = require("express");
const router = express.Router();

const authRoutes = require("../authRoutes");
const patientRoutes = require("../patientRoutes");
const doctorRoutes = require("../doctorRoutes");
const nurseRoutes = require("../nurseRoutes");
const familyRoutes = require("../familyRoutes");
const appointmentRoutes = require("../appointmentRoutes");
const prescriptionRoutes = require("../prescriptionRoutes");
const medicationRoutes = require("../medicationRoutes");
const medicalRecordRoutes = require("../medicalRecordRoutes");
const careRoutes = require("../careRoutes");
const notificationRoutes = require("../notificationRoutes");
const messageRoutes = require("../messageRoutes");
const emergencyRoutes = require("../emergencyRoutes");
const adminRoutes = require("../adminRoutes");
const analyticsRoutes = require("../analyticsRoutes");
const dietRoutes = require("../dietRoutes");

router.use("/auth", authRoutes);
router.use("/patients", patientRoutes);
router.use("/doctors", doctorRoutes);
router.use("/nurse", nurseRoutes);
router.use("/family", familyRoutes);
router.use("/appointments", appointmentRoutes);
router.use("/prescriptions", prescriptionRoutes);
router.use("/medications", medicationRoutes);
router.use("/medical-records", medicalRecordRoutes);
router.use("/care", careRoutes);
router.use("/notifications", notificationRoutes);
router.use("/messages", messageRoutes);
router.use("/emergencies", emergencyRoutes);
router.use("/admin", adminRoutes);
router.use("/analytics", analyticsRoutes);
router.use("/diet", dietRoutes);

module.exports = router;
