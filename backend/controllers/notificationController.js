const Notification = require("../models/Notification");
const ApiError = require("../utils/ApiError");
const { sendSuccess } = require("../utils/response");

exports.getMyNotifications = async (req, res, next) => {
  try {
    const limit = Math.min(100, parseInt(req.query.limit, 10) || 40);
    const filter = { recipientUserId: req.auth.userId };
    if (req.query.unreadOnly === "true") {
      filter.isRead = false;
    }

    const [notifications, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(limit).lean(),
      Notification.countDocuments({ recipientUserId: req.auth.userId, isRead: false })
    ]);

    return sendSuccess(res, { notifications, unreadCount });
  } catch (err) {
    next(err);
  }
};

exports.markNotificationRead = async (req, res, next) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipientUserId: req.auth.userId },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true }
    );
    if (!notification) {
      throw new ApiError(404, "Notification not found");
    }
    return sendSuccess(res, { notification }, "Notification marked as read");
  } catch (err) {
    next(err);
  }
};

exports.markAllNotificationsRead = async (req, res, next) => {
  try {
    await Notification.updateMany(
      { recipientUserId: req.auth.userId, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );
    return sendSuccess(res, null, "All notifications marked as read");
  } catch (err) {
    next(err);
  }
};
