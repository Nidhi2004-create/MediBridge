const path = require("path");
const fs = require("fs");
const Conversation = require("../models/Conversation");
const Message = require("../models/Message");
const Patient = require("../models/Patient");
const Doctor = require("../models/Doctor");
const Nurse = require("../models/Nurse");
const FamilyRelationship = require("../models/FamilyRelationship");
const ApiError = require("../utils/ApiError");
const { sendSuccess } = require("../utils/response");
const { verifyPatientAccess } = require("../middleware/accessControl");
const { privateUploadsDir } = require("../middleware/uploadMiddleware");
const { createNotification, getIO } = require("../services/careCoordinationService");
const { isUserOnline } = require("../services/socketService");
const { sanitizeString } = require("../validators/validators");

/**
 * Helper to compute authorized participants for a channel around a patient.
 */
async function resolveAuthorizedParticipants(auth, patient, channelType, targetUserId = null) {
  const doctor = patient.primaryDoctorId
    ? await Doctor.findById(patient.primaryDoctorId).populate("userId", "name role")
    : null;
  const nurse = patient.assignedNurseId
    ? await Nurse.findById(patient.assignedNurseId).populate("userId", "name role")
    : null;

  const participants = [];
  const add = (userId, role, name) => {
    if (!userId) return;
    if (!participants.some((p) => p.userId.toString() === userId.toString())) {
      participants.push({ userId, role, name });
    }
  };

  if (channelType === "PATIENT_DOCTOR") {
    if (!doctor?.userId) throw new ApiError(400, "No primary doctor assigned to this patient");
    add(patient.userId, "PATIENT", patient.name);
    add(doctor.userId._id, "DOCTOR", doctor.name);
  } else if (channelType === "PATIENT_NURSE") {
    if (!nurse?.userId) throw new ApiError(400, "No nurse assigned to this patient");
    add(patient.userId, "PATIENT", patient.name);
    add(nurse.userId._id, "NURSE", nurse.name);
  } else if (channelType === "NURSE_DOCTOR") {
    if (!nurse?.userId || !doctor?.userId) {
      throw new ApiError(400, "Both an assigned nurse and primary doctor are required");
    }
    add(nurse.userId._id, "NURSE", nurse.name);
    add(doctor.userId._id, "DOCTOR", doctor.name);
  } else if (channelType === "NURSE_FAMILY") {
    if (!nurse?.userId) throw new ApiError(400, "No nurse assigned to this patient");
    add(nurse.userId._id, "NURSE", nurse.name);
    if (auth.role === "FAMILY_MEMBER") {
      add(auth.userId, "FAMILY_MEMBER", auth.user.name);
    } else if (targetUserId) {
      const rel = await FamilyRelationship.findOne({
        patientId: patient._id,
        familyUserId: targetUserId,
        consentStatus: "ACTIVE"
      }).populate("familyUserId", "name");
      if (!rel) throw new ApiError(403, "Target family member is not actively consented");
      add(rel.familyUserId._id, "FAMILY_MEMBER", rel.familyUserId.name);
    } else {
      const rel = await FamilyRelationship.findOne({
        patientId: patient._id,
        consentStatus: "ACTIVE"
      }).populate("familyUserId", "name");
      if (!rel) throw new ApiError(400, "No consented family member linked to this patient");
      add(rel.familyUserId._id, "FAMILY_MEMBER", rel.familyUserId.name);
    }
  } else if (channelType === "CARE_TEAM") {
    add(patient.userId, "PATIENT", patient.name);
    if (doctor?.userId) add(doctor.userId._id, "DOCTOR", doctor.name);
    if (nurse?.userId) add(nurse.userId._id, "NURSE", nurse.name);
    const activeFamilies = await FamilyRelationship.find({
      patientId: patient._id,
      consentStatus: "ACTIVE",
      "permissions.careUpdates": true
    }).populate("familyUserId", "name");
    for (const f of activeFamilies) {
      if (f.familyUserId) add(f.familyUserId._id, "FAMILY_MEMBER", f.familyUserId.name);
    }
  } else {
    throw new ApiError(400, "Invalid channelType");
  }

  const isCallerParticipant = participants.some(
    (p) => p.userId.toString() === auth.userId.toString()
  );
  if (!isCallerParticipant) {
    throw new ApiError(403, "You are not an authorized participant for this channel");
  }

  return participants;
}

/**
 * GET /api/v1/messages/conversations
 */
exports.listMyConversations = async (req, res, next) => {
  try {
    const conversations = await Conversation.find({
      "participants.userId": req.auth.userId
    })
      .populate("patientId", "name")
      .sort({ lastMessageAt: -1 })
      .lean();

    const enriched = await Promise.all(
      conversations.map(async (conv) => {
        const unreadCount = await Message.countDocuments({
          conversationId: conv._id,
          senderId: { $ne: req.auth.userId },
          "readBy.userId": { $ne: req.auth.userId }
        });
        const participantsWithPresence = conv.participants.map((p) => ({
          ...p,
          online: isUserOnline(p.userId)
        }));
        return {
          ...conv,
          participants: participantsWithPresence,
          unreadCount
        };
      })
    );

    return sendSuccess(res, enriched);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/messages/conversations
 * Create or return an authorized conversation channel.
 */
exports.getOrCreateConversation = async (req, res, next) => {
  try {
    const { channelType, targetUserId } = req.body;
    const patientId =
      req.auth.role === "PATIENT" ? req.auth.profileId : req.body.patientId;

    const { patient } = await verifyPatientAccess(req.auth, patientId);
    const participants = await resolveAuthorizedParticipants(
      req.auth,
      patient,
      channelType,
      targetUserId
    );

    const participantIds = participants.map((p) => p.userId).sort();
    let conversation = await Conversation.findOne({
      patientId: patient._id,
      channelType,
      "participants.userId": { $all: participantIds },
      participants: { $size: participantIds.length }
    });

    if (!conversation) {
      const labelMap = {
        PATIENT_DOCTOR: `Doctor Consultation • ${patient.name}`,
        PATIENT_NURSE: `Care Coordinator • ${patient.name}`,
        NURSE_FAMILY: `Family Care Coordination • ${patient.name}`,
        NURSE_DOCTOR: `Clinical Coordination • ${patient.name}`,
        CARE_TEAM: `Care Circle • ${patient.name}`
      };

      conversation = await Conversation.create({
        patientId: patient._id,
        channelType,
        title: labelMap[channelType] || `Care Channel • ${patient.name}`,
        participants
      });
    }

    return sendSuccess(res, { conversation }, "Conversation ready");
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/messages/conversations/:conversationId
 * Fetch authorized message history & mark unread messages as read.
 */
exports.getConversationMessages = async (req, res, next) => {
  try {
    const conv = await Conversation.findById(req.params.conversationId).lean();
    if (!conv) {
      throw new ApiError(404, "Conversation not found");
    }

    const isParticipant = conv.participants.some(
      (p) => p.userId.toString() === req.auth.userId.toString()
    );
    if (!isParticipant) {
      throw new ApiError(403, "Access denied to this conversation");
    }

    await Message.updateMany(
      {
        conversationId: conv._id,
        "readBy.userId": { $ne: req.auth.userId }
      },
      {
        $push: { readBy: { userId: req.auth.userId, readAt: new Date() } }
      }
    );

    const messages = await Message.find({ conversationId: conv._id })
      .sort({ createdAt: 1 })
      .limit(200)
      .lean();

    const io = getIO();
    if (io) {
      io.to(`conv:${conv._id}`).emit("messages_read", {
        conversationId: conv._id.toString(),
        userId: req.auth.userId.toString()
      });
    }

    return sendSuccess(res, {
      conversation: {
        ...conv,
        participants: conv.participants.map((p) => ({
          ...p,
          online: isUserOnline(p.userId)
        }))
      },
      messages
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/messages/conversations/:conversationId
 * Send a persistent message with optional validated attachment.
 */
exports.sendMessage = async (req, res, next) => {
  try {
    const conv = await Conversation.findById(req.params.conversationId);
    if (!conv) {
      throw new ApiError(404, "Conversation not found");
    }

    const isParticipant = conv.participants.some(
      (p) => p.userId.toString() === req.auth.userId.toString()
    );
    if (!isParticipant) {
      throw new ApiError(403, "Not authorized to send messages in this conversation");
    }

    const content = sanitizeString(req.body.content, 4000);
    if (!content && !req.file) {
      throw new ApiError(400, "Message text or attachment is required");
    }

    const attachments = req.file
      ? [
          {
            storedFilename: req.file.filename,
            originalFilename: req.file.originalname,
            mimeType: req.file.mimetype,
            sizeBytes: req.file.size
          }
        ]
      : [];

    const message = await Message.create({
      conversationId: conv._id,
      patientId: conv.patientId,
      senderId: req.auth.userId,
      senderName: req.auth.user.name,
      senderRole: req.auth.role,
      content: content || `[Attachment: ${req.file.originalname}]`,
      attachments,
      readBy: [{ userId: req.auth.userId, readAt: new Date() }]
    });

    conv.lastMessageAt = new Date();
    conv.lastMessagePreview = message.content.slice(0, 120);
    await conv.save();

    const io = getIO();
    if (io) {
      io.to(`conv:${conv._id}`).emit("receive_message", message);
    }

    for (const p of conv.participants) {
      if (p.userId.toString() !== req.auth.userId.toString()) {
        if (io) {
          io.to(`user:${p.userId}`).emit("conversation_message", {
            conversationId: conv._id.toString(),
            message
          });
        }
        await createNotification({
          recipientUserId: p.userId,
          patientId: conv.patientId,
          type: "NEW_MESSAGE",
          title: `New message from ${req.auth.user.name}`,
          message: message.content.slice(0, 100),
          relatedEntityType: "Conversation",
          relatedEntityId: conv._id.toString()
        });
      }
    }

    return sendSuccess(res, { message }, "Message sent", 201);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/messages/attachments/:messageId/:filename
 */
exports.downloadMessageAttachment = async (req, res, next) => {
  try {
    const msg = await Message.findById(req.params.messageId);
    if (!msg) throw new ApiError(404, "Message not found");

    const conv = await Conversation.findById(msg.conversationId);
    const isParticipant = conv?.participants.some(
      (p) => p.userId.toString() === req.auth.userId.toString()
    );
    if (!isParticipant) throw new ApiError(403, "Access denied");

    const safeName = path.basename(req.params.filename);
    const att = (msg.attachments || []).find((a) => a.storedFilename === safeName);
    if (!att) throw new ApiError(404, "Attachment not found");

    const fullPath = path.join(privateUploadsDir, safeName);
    if (!fs.existsSync(fullPath)) throw new ApiError(404, "Attachment file missing");

    res.setHeader("Content-Type", att.mimeType || "application/octet-stream");
    res.setHeader("Content-Disposition", `inline; filename="${att.originalFilename || safeName}"`);
    return res.sendFile(fullPath);
  } catch (err) {
    next(err);
  }
};
