const ApiError = require("../utils/ApiError");

function assertRequired(obj, fields) {
  const missing = fields.filter((f) => {
    const val = obj[f];
    return val === undefined || val === null || (typeof val === "string" && val.trim() === "");
  });
  if (missing.length > 0) {
    throw new ApiError(400, `Missing required fields: ${missing.join(", ")}`);
  }
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

function sanitizeString(value, maxLen = 1000) {
  if (value === undefined || value === null) return "";
  return String(value).trim().slice(0, maxLen);
}

function parsePagination(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

module.exports = {
  assertRequired,
  isValidEmail,
  sanitizeString,
  parsePagination
};
