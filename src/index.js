require('dotenv').config();
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth');
const widgetRoutes = require('./routes/widgets');
const widgetDeliveryRoutes = require('./routes/widgetDelivery');
const submissionRoutes = require('./routes/submissions');
const dashboardRoutes = require('./routes/dashboard');
const { jsonParseErrorHandler, notFoundHandler, finalErrorHandler } = require('./middleware/errorHandler');

const app = express();

// 10kb is generous for a lead-capture form and small enough that an
// oversized payload gets a clean 413 instead of chewing memory.
app.use(express.json({ limit: '10kb' }));
app.use(jsonParseErrorHandler);

app.get('/healthz', (req, res) => res.json({ status: 'ok' }));

// --- Path 1: Widget Owner (authenticated) ---
const adminOrigins = (process.env.ADMIN_CORS_ORIGINS || '').split(',').filter(Boolean);
app.use(
  '/api',
  cors({
    origin: adminOrigins.length ? adminOrigins : true,
    credentials: false,
  })
);
app.use('/api/auth', authRoutes);
app.use('/api/widgets', widgetRoutes);
app.use('/api/dashboard', dashboardRoutes);

// --- Path 2: Customer Website (public, cached, CORS: *) ---
app.use('/', widgetDeliveryRoutes); // GET /widget.js, GET /widgets/:id/config

// --- Path 3: Website Visitor (public, CORS: *, hardened) ---
app.use('/api', submissionRoutes); // POST /api/submissions

app.use(notFoundHandler);
app.use(finalErrorHandler);

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`[server] listening on http://localhost:${port}`);
  console.log(`[server] geo mode: ${process.env.GEO_MODE || 'mock'}, email mode: ${process.env.EMAIL_MODE || 'console'}`);
});

module.exports = app;
