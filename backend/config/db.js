const mongoose = require("mongoose");
const env = require("./env");
const logger = require("../utils/logger");

const connectDB = async (uriOverride = null) => {
  const mongoUri = uriOverride || env.MONGO_URI;
  const conn = await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 5000
  });
  logger.info("MongoDB connected", {
    host: conn.connection.host,
    name: conn.connection.name
  });
  return conn;
};

module.exports = connectDB;
