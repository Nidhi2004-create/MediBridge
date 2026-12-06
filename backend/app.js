const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const path = require("path");
const mongoose = require("mongoose");
const env = require("./config/env");
const v1Routes = require("./routes/v1");
const { apiLimiter } = require("./middleware/rateLimitMiddleware");
const { notFoundHandler, errorHandler } = require("./middleware/errorMiddleware");

function createApp() {
  const app = express();
  app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false
    })
  );

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (
          env.NODE_ENV !== "production" ||
          !env.HAS_EXPLICIT_CORS ||
          env.CORS_ORIGINS.includes(origin)
        ) {
          return cb(null, true);
        }
        return cb(new Error("CORS policy: origin not allowed"));
      },
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      credentials: true
    })
  );

  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true, limit: "2mb" }));

  // Health & Readiness Check
  app.get("/api/health", (req, res) => {
    const isDbConnected = mongoose.connection.readyState === 1;
    res.status(isDbConnected ? 200 : 503).json({
      success: true,
      status: isDbConnected ? "ok" : "degraded",
      app: "MediBridge Healthcare Coordination Platform",
      version: "2.0.0",
      timestamp: new Date().toISOString(),
      database: isDbConnected ? "Connected" : "Disconnected"
    });
  });

  // Versioned API routes
  app.use("/api/v1", apiLimiter, v1Routes);
  app.use("/api", apiLimiter, v1Routes);

  // Serve frontend static assets & pages (note: private uploads are NOT served statically)
  app.use(express.static(path.join(__dirname, "..", "frontend")));

  app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "..", "frontend", "index.html"));
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = createApp;
