const rateLimit = require('express-rate-limit');

const WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS || 60000);
const MAX_PER_IP = Number(process.env.RATE_LIMIT_MAX_PER_IP || 30);
const MAX_PER_WIDGET = Number(process.env.RATE_LIMIT_MAX_PER_WIDGET || 60);

// Per-IP limiter: a flood from one visitor (or bot) can't take the endpoint
// down, and everyone else keeps getting served (Probe 3: a normal request
// right after a burst still succeeds).
const perIpLimiter = rateLimit({
  windowMs: WINDOW_MS,
  max: MAX_PER_IP,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests from this IP, slow down.' },
  handler: (req, res, next, options) => {
    res.status(429).json(options.message);
  },
});

// Per-widget limiter: a single widget being hammered (e.g. from many IPs,
// or one determined bot rotating IPs) shouldn't be able to fill a tenant's
// table or run up their email/webhook side-effect bill. Deliberately a
// simple in-memory sliding-window counter — swap for a Redis-backed limiter
// before running more than one server instance.
const widgetHits = new Map(); // widgetId -> [timestamps]

function perWidgetLimiter(req, res, next) {
  const widgetId = req.body && req.body.widgetId;
  if (!widgetId) return next(); // validation layer will reject this shortly after

  const now = Date.now();
  const windowStart = now - WINDOW_MS;
  const hits = (widgetHits.get(widgetId) || []).filter((t) => t > windowStart);

  if (hits.length >= MAX_PER_WIDGET) {
    widgetHits.set(widgetId, hits);
    return res.status(429).json({ error: 'Too many submissions for this widget, slow down.' });
  }

  hits.push(now);
  widgetHits.set(widgetId, hits);
  next();
}

module.exports = { perIpLimiter, perWidgetLimiter };
