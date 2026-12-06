require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });

const isProd = process.env.NODE_ENV === "production";
const jwtSecret = process.env.JWT_SECRET;
const jwtRefreshSecret = process.env.JWT_REFRESH_SECRET || (jwtSecret ? `${jwtSecret}_refresh` : undefined);

if (isProd && (!jwtSecret || jwtSecret.length < 16)) {
  throw new Error("JWT_SECRET must be set and at least 16 characters in production.");
}

const defaultOrigins = ["http://localhost:5001", "http://127.0.0.1:5001", "http://localhost:3000"];
if (process.env.RENDER_EXTERNAL_URL) {
  defaultOrigins.push(process.env.RENDER_EXTERNAL_URL.trim());
}

module.exports = {
  PORT: Number(process.env.PORT) || 5001,
  MONGO_URI: process.env.MONGO_URI || "mongodb://127.0.0.1:27017/medibridge",
  JWT_SECRET: jwtSecret || "medibridge_dev_jwt_secret_change_in_prod_2026",
  JWT_REFRESH_SECRET: jwtRefreshSecret || "medibridge_dev_refresh_secret_change_in_prod_2026",
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "2h",
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
  NODE_ENV: process.env.NODE_ENV || "development",
  CORS_ORIGINS: process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean)
    : defaultOrigins,
  HAS_EXPLICIT_CORS: Boolean(process.env.CORS_ORIGINS),
  MAX_UPLOAD_BYTES: 10 * 1024 * 1024 // 10MB
};
