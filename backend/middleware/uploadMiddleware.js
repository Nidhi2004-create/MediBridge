const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const ApiError = require("../utils/ApiError");
const env = require("../config/env");

// Store private medical files outside publicly served static routes
const privateUploadsDir = path.join(__dirname, "..", "uploads", "private");
if (!fs.existsSync(privateUploadsDir)) {
  fs.mkdirSync(privateUploadsDir, { recursive: true });
}

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png"
]);

const ALLOWED_EXTENSIONS = new Set([".pdf", ".jpg", ".jpeg", ".png"]);

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, privateUploadsDir);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const randomId = crypto.randomBytes(12).toString("hex");
    cb(null, `med-${Date.now()}-${randomId}${ext}`);
  }
});

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(file.mimetype) || !ALLOWED_EXTENSIONS.has(ext)) {
    return cb(
      new ApiError(400, "Only PDF, JPEG, and PNG files are allowed")
    );
  }
  cb(null, true);
}

const uploadMedicalFile = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: env.MAX_UPLOAD_BYTES
  }
});

module.exports = {
  uploadMedicalFile,
  privateUploadsDir,
  ALLOWED_MIME_TYPES
};
