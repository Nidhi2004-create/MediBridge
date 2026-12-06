const http = require("http");
const { Server } = require("socket.io");
const env = require("./config/env");
const connectDB = require("./config/db");
const createApp = require("./app");
const { initSocketServer } = require("./services/socketService");
const logger = require("./utils/logger");

async function startServer() {
  try {
    await connectDB();
  } catch (err) {
    logger.error("Failed to connect to MongoDB on startup", { error: err.message });
    process.exit(1);
  }

  const app = createApp();
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: {
      origin: env.NODE_ENV !== "production" || !env.HAS_EXPLICIT_CORS ? true : env.CORS_ORIGINS,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      credentials: true
    }
  });

  initSocketServer(io);

  server.listen(env.PORT, () => {
    logger.info(`MediBridge Server listening on http://localhost:${env.PORT}`, {
      env: env.NODE_ENV
    });
  });
}

if (require.main === module) {
  startServer();
}

module.exports = { startServer };
