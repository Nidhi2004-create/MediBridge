const express = require("express");
const router = express.Router();
const familyController = require("../controllers/familyController");
const { authenticate, authorizeRoles } = require("../middleware/authMiddleware");

router.use(authenticate);

// Patient consent management
router.get("/my-links", authorizeRoles("PATIENT"), familyController.getMyFamilyRelationships);
router.post("/grant", authorizeRoles("PATIENT"), familyController.grantFamilyAccess);
router.patch("/:relationshipId/permissions", authorizeRoles("PATIENT"), familyController.updateFamilyPermissions);
router.post("/:relationshipId/revoke", authorizeRoles("PATIENT"), familyController.revokeFamilyAccess);

// Family caregiver portal
router.get("/overview", authorizeRoles("FAMILY_MEMBER"), familyController.getFamilyOverview);
router.post("/assistance-requests", authorizeRoles("FAMILY_MEMBER"), familyController.requestNurseAssistance);
router.post("/contact-logs/:logId/respond", authorizeRoles("FAMILY_MEMBER"), familyController.respondToContactLog);

module.exports = router;
