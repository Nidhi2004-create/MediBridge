const jwt = require("jsonwebtoken");
const env = require("../config/env");
const Conversation = require("../models/Conversation");
const Message = require("../models/Message");
const { resolveAuthContext } = require("../middleware/authMiddleware");
const { createNotification, setIO } = require("./careCoordinationService");
const logger = require("../utils/logger");

const onlineUsers = new Map(); // userId -> Set<socketId>

function isUserOnline(userId) {
  const set = onlineUsers.get(String(userId));
  return Boolean(set && set.size > 0);
}

function getOnlineUserIds() {
  return Array.from(onlineUsers.keys());
}

function initSocketServer(io) {
  setIO(io);

  // Authenticate every Socket.IO connection via JWT
  io.use(async (socket, next) => {
    try {
      const rawToken =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization || "").replace(/^Bearer\s+/i, "");

      if (!rawToken) {
        return next(new Error("Authentication token required"));
      }

      const decoded = jwt.verify(rawToken, env.JWT_SECRET);
      if (decoded.type !== "access") {
        return next(new Error("Invalid token type"));
      }

      const authCtx = await resolveAuthContext(decoded);
      socket.auth = authCtx;
      next();
    } catch (err) {
      next(new Error("Unauthorized socket connection"));
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.auth.userId.toString();
    const userRoom = `user:${userId}`;

    socket.join(userRoom);
    if (!onlineUsers.has(userId)) {
      onlineUsers.set(userId, new Set());
    }
    onlineUsers.get(userId).add(socket.id);

    io.emit("presence_update", { userId, online: true });
    logger.info("Authenticated socket connected", {
      userId,
      role: socket.auth.role,
      socketId: socket.id
    });

    socket.on("join_conversation", async ({ conversationId }, ack) => {
      try {
        const conv = await Conversation.findById(conversationId).lean();
        if (!conv) {
          if (typeof ack === "function") ack({ success: false, message: "Conversation not found" });
          return;
        }
        const isParticipant = conv.participants.some(
          (p) => p.userId.toString() === userId
        );
        if (!isParticipant) {
          if (typeof ack === "function") ack({ success: false, message: "Access denied" });
          return;
        }

        socket.join(`conv:${conversationId}`);
        if (typeof ack === "function") ack({ success: true, conversationId });
      } catch (err) {
        if (typeof ack === "function") ack({ success: false, message: err.message });
      }
    });

    socket.on("send_message", async ({ conversationId, content }, ack) => {
      try {
        const cleanContent = String(content || "").trim();
        if (!conversationId || !cleanContent) {
          if (typeof ack === "function") ack({ success: false, message: "Message content required" });
          return;
        }

        const conv = await Conversation.findById(conversationId);
        if (!conv) {
          if (typeof ack === "function") ack({ success: false, message: "Conversation not found" });
          return;
        }

        const isParticipant = conv.participants.some(
          (p) => p.userId.toString() === userId
        );
        if (!isParticipant) {
          if (typeof ack === "function") ack({ success: false, message: "Not authorized for this conversation" });
          return;
        }

        const msg = await Message.create({
          conversationId: conv._id,
          patientId: conv.patientId,
          senderId: socket.auth.userId,
          senderName: socket.auth.user.name,
          senderRole: socket.auth.role,
          content: cleanContent,
          readBy: [{ userId: socket.auth.userId, readAt: new Date() }]
        });

        conv.lastMessageAt = new Date();
        conv.lastMessagePreview = cleanContent.slice(0, 120);
        await conv.save();

        io.to(`conv:${conversationId}`).emit("receive_message", msg);

        // Also notify participants in their personal rooms
        for (const p of conv.participants) {
          const pid = p.userId.toString();
          if (pid !== userId) {
            io.to(`user:${pid}`).emit("conversation_message", { conversationId, message: msg });
            await createNotification({
              recipientUserId: p.userId,
              patientId: conv.patientId,
              type: "NEW_MESSAGE",
              title: `New message from ${socket.auth.user.name}`,
              message: cleanContent.slice(0, 100),
              relatedEntityType: "Conversation",
              relatedEntityId: conversationId
            });
          }
        }

        if (typeof ack === "function") ack({ success: true, message: msg });
      } catch (err) {
        if (typeof ack === "function") ack({ success: false, message: err.message });
      }
    });

    socket.on("disconnect", () => {
      const set = onlineUsers.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          onlineUsers.delete(userId);
          io.emit("presence_update", { userId, online: false });
        }
      }
    });
  });
}

module.exports = {
  initSocketServer,
  isUserOnline,
  getOnlineUserIds
};
