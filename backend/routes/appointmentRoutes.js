const express = require("express");
const router = express.Router();
const appointmentController = require("../controllers/appointmentController");
const { authenticate, authorizeRoles } = require("../middleware/authMiddleware");

router.use(authenticate);

router.post("/", authorizeRoles("PATIENT", "FAMILY_MEMBER"), appointmentController.bookAppointment);
router.get("/", appointmentController.getMyAppointments);
router.patch("/:id/status", authorizeRoles("DOCTOR"), appointmentController.updateAppointmentStatus);
router.post("/:id/cancel", authorizeRoles("PATIENT", "FAMILY_MEMBER"), appointmentController.cancelAppointment);

module.exports = router;
