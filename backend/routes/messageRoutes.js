const express = require("express");
const router = express.Router();
const messageController = require("../controllers/messageController");
const { authenticate } = require("../middleware/authMiddleware");
const { uploadMedicalFile } = require("../middleware/uploadMiddleware");

router.use(authenticate);

router.get("/conversations", messageController.listMyConversations);
router.post("/conversations", messageController.getOrCreateConversation);
router.get("/conversations/:conversationId", messageController.getConversationMessages);
router.post(
  "/conversations/:conversationId",
  uploadMedicalFile.single("attachment"),
  messageController.sendMessage
);
router.get("/attachments/:messageId/:filename", messageController.downloadMessageAttachment);

module.exports = router;
