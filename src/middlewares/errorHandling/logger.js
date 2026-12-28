function writeLog(level, message, context = {}) {
  const entry = {
    ...context,
    timestamp: new Date().toISOString(),
    level,
    message,
  };

  const output = JSON.stringify(entry);

  switch (level) {
    case "error":
      console.error(output);
      break;

    case "warn":
      console.warn(output);
      break;

    default:
      console.info(output);
  }
}

export const logger = Object.freeze({
  info(message, context) {
    writeLog("info", message, context);
  },

  warn(message, context) {
    writeLog("warn", message, context);
  },

  error(message, context) {
    writeLog("error", message, context);
  },
});
