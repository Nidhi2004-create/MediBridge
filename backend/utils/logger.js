const env = require("../config/env");

function formatLog(level, message, meta = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(Object.keys(meta).length ? { meta } : {})
  };
  return JSON.stringify(entry);
}

const logger = {
  info(message, meta) {
    console.log(formatLog("INFO", message, meta));
  },
  warn(message, meta) {
    console.warn(formatLog("WARN", message, meta));
  },
  error(message, meta) {
    if (env.NODE_ENV === "test" && process.env.QUIET_TEST_LOGS === "true") return;
    console.error(formatLog("ERROR", message, meta));
  }
};

module.exports = logger;
