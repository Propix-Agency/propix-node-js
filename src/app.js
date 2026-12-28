import express from "express";
import morgan from "morgan";

import router from "./routes.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middlewares/errorHandling/errorHandler.js";
import { requestIdMiddleware } from "./middlewares/errorHandling/requestId.js";

const app = express();

// ==========================================
// Application Settings
// ==========================================

app.disable("x-powered-by");

// ==========================================
// Global Middlewares
// ==========================================

// Assign a unique ID to every incoming request.
app.use(requestIdMiddleware);

// Structured HTTP access logging without query strings or sensitive data.
app.use(
  morgan((tokens, req, res) => {
    return JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "info",
      message: "HTTP request",
      requestId: req.requestId,
      method: tokens.method(req, res),
      path: req.path,
      status: Number(tokens.status(req, res)),
      responseTimeMs: Number(tokens["response-time"](req, res)),
      contentLength: tokens.res(req, res, "content-length") ?? null,
    });
  }),
);

// ==========================================
// Body Parsers
// ==========================================

app.use(
  express.json({
    limit: "1mb",
  }),
);

app.use(
  express.urlencoded({
    extended: true,
    limit: "1mb",
  }),
);

// ==========================================
// Application Routes
// ==========================================

app.use(router);

// ==========================================
// Centralized Error Handling
// ==========================================

// Handles requests that do not match any registered route.
app.use(notFoundHandler);

// Handles errors forwarded by routes and middlewares.
app.use(errorHandler);

export default app;
