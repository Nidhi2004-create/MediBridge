const express = require("express");
const router = express.Router();
const adminController = require("../controllers/adminController");
const { authenticate, authorizeRoles } = require("../middleware/authMiddleware");

router.use(authenticate, authorizeRoles("ADMIN"));

router.get("/overview", adminController.getAdminOverview);
router.get("/users", adminController.listUsers);
router.patch("/users/:userId/status", adminController.updateUserStatus);
router.get("/care-assignments", adminController.listCareAssignments);
router.patch("/care-assignments/:patientId", adminController.assignCareTeam);
router.get("/audit-logs", adminController.getAuditLogs);
router.get("/settings", adminController.getPlatformSettings);
router.put("/settings", adminController.upsertPlatformSetting);

module.exports = router;
