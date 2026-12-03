import express from 'express';
import morgan from 'morgan';
import router from './routes.js';
import { errorHandler } from './middlewares/errorHandling/errorHandler.js';

const app = express();

// ==========================================
// Application Settings
// ==========================================

app.disable('x-powered-by');

// ==========================================
// Global Middlewares
// ==========================================

app.use(morgan('combined'));

app.use(
  express.json({
    limit: '1mb',
  }),
);

app.use(
  express.urlencoded({
    extended: true,
    limit: '1mb',
  }),
);

app.use(router);

// Keep the error handler after all routes and parsers.
app.use(errorHandler);

export default app;
