const AuditLog = require("../models/AuditLog");
const logger = require("../utils/logger");

async function recordAudit({
  actorUserId = null,
  actorRole = "SYSTEM",
  actorEmail = "",
  action,
  resourceType,
  resourceId = "",
  patientId = null,
  status = "SUCCESS",
  ipAddress = "",
  details = {}
}) {
  try {
    await AuditLog.create({
      actorUserId,
      actorRole,
      actorEmail,
      action,
      resourceType,
      resourceId: resourceId ? String(resourceId) : "",
      patientId: patientId || undefined,
      status,
      ipAddress,
      details
    });
  } catch (err) {
    logger.warn("Audit log write failed", { error: err.message, action });
  }
}

module.exports = { recordAudit };
