const express = require("express");
const router = express.Router();
const nurseController = require("../controllers/nurseController");
const { authenticate, authorizeRoles } = require("../middleware/authMiddleware");

router.use(authenticate, authorizeRoles("NURSE"));

router.get("/overview", nurseController.getNurseOverview);
router.get("/patients/:patientId/workspace", nurseController.getPatientWorkspace);
router.post("/care-plans", nurseController.createCarePlan);
router.post("/tasks", nurseController.createCareTask);
router.patch("/tasks/:taskId", nurseController.updateCareTask);
router.post("/check-ins", nurseController.createPatientCheckIn);
router.post("/family-contact", nurseController.contactFamilyMember);
router.patch("/family-contact/:logId", nurseController.updateFamilyContactLog);

module.exports = router;
