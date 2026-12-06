const ApiError = require("../utils/ApiError");
const logger = require("../utils/logger");
const env = require("../config/env");

function notFoundHandler(req, res, next) {
  if (req.originalUrl.startsWith("/api")) {
    return next(new ApiError(404, `API route not found: ${req.method} ${req.originalUrl}`));
  }
  return res.status(404).send("Resource not found");
}

function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || "Internal server error";

  if (err.name === "ValidationError") {
    statusCode = 400;
    message = Object.values(err.errors)
      .map((e) => e.message)
      .join(", ");
  } else if (err.code === 11000) {
    statusCode = 409;
    const fields = Object.keys(err.keyPattern || {});
    message = `Duplicate value for ${fields.join(", ") || "unique field"}`;
  } else if (err.name === "CastError") {
    statusCode = 400;
    message = `Invalid identifier format for ${err.path}`;
  } else if (err.name === "MulterError") {
    statusCode = 400;
    message = err.code === "LIMIT_FILE_SIZE" ? "File size exceeds 10MB limit" : err.message;
  }

  if (statusCode >= 500) {
    logger.error("Unhandled server error", {
      statusCode,
      message: err.message,
      path: req.originalUrl,
      method: req.method
    });
    if (env.NODE_ENV === "production") {
      message = "An unexpected server error occurred";
    }
  }

  return res.status(statusCode).json({
    success: false,
    message,
    ...(err.details ? { details: err.details } : {})
  });
}

module.exports = {
  notFoundHandler,
  errorHandler
};
