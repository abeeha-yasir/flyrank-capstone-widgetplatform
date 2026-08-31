const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const { z } = require('zod');
const { query } = require('../db');
const { perIpLimiter, perWidgetLimiter } = require('../middleware/rateLimit');
const { isHoneypotTripped } = require('../services/spamCheck');
const geoEnrichment = require('../services/geoEnrichment');
const emailNotify = require('../services/emailNotify');

const router = express.Router();

// This is the one endpoint on the whole platform that must accept requests
// from an origin it has never seen before — that's the point. Wide open on
// purpose, and hardened everywhere else instead.
const publicCors = cors({ origin: '*', methods: ['POST', 'OPTIONS'] });
router.options('/submissions', publicCors);

const submissionSchema = z.object({
  widgetId: z.string().uuid('widgetId must be a valid UUID'),
  formData: z.record(z.string().max(2000)).refine((obj) => Object.keys(obj).length <= 20, {
    message: 'Too many fields in formData',
  }),
});

function getClientIp(req) {
  // Trust X-Forwarded-For only if you also configure `app.set('trust proxy', ...)`
  // for your real deployment topology. For local/dev use, req.ip is enough.
  return req.ip || req.socket.remoteAddress || 'unknown';
}

router.post('/submissions', publicCors, perIpLimiter, perWidgetLimiter, async (req, res, next) => {
  try {
    const parsed = submissionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid submission payload', details: parsed.error.flatten() });
    }
    const { widgetId, formData } = parsed.data;

    // Honeypot check happens before any DB write. A tripped honeypot is
    // silently accepted (200) but never stored — the bot gets no signal
    // that anything was different.
    if (isHoneypotTripped(formData)) {
      console.warn(`[spam] honeypot tripped for widget ${widgetId}, dropping submission silently`);
      return res.status(200).json({ status: 'ok' });
    }

    const widgetResult = await query('SELECT id, tenant_id, title, is_active FROM widgets WHERE id = $1', [
      widgetId,
    ]);
    if (widgetResult.rows.length === 0 || !widgetResult.rows[0].is_active) {
      return res.status(404).json({ error: 'Widget not found' });
    }
    const widget = widgetResult.rows[0];

    // Strip the honeypot field itself before persisting real form data.
    const cleanFormData = { ...formData };
    delete cleanFormData.website;

    const ip = getClientIp(req);

    // Enrichment: provider A -> provider B -> degrade to no geo data.
    // Never allowed to block or fail the submission.
    let geo = null;
    try {
      geo = await geoEnrichment.enrich(ip);
    } catch (err) {
      console.warn('[geo] enrichment threw unexpectedly, continuing without geo data:', err.message);
    }

    const insertResult = await query(
      `INSERT INTO submissions (id, widget_id, tenant_id, data, ip, geo_country, geo_city, geo_provider)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8)
       RETURNING id, created_at`,
      [
        uuidv4(),
        widget.id,
        widget.tenant_id,
        JSON.stringify(cleanFormData),
        ip,
        geo ? geo.country : null,
        geo ? geo.city : null,
        geo ? geo.provider : null,
      ]
    );

    // Safe side effect: a confirmation email/webhook. Its failure must
    // never affect the response we already have — the submission is
    // already durably stored above.
    try {
      await emailNotify.sendConfirmationEmail({
        to: cleanFormData.email || 'unknown@example.com',
        widgetTitle: widget.title,
      });
    } catch (err) {
      console.warn('[email] confirmation side-effect failed (submission still stored):', err.message);
    }

    res.status(201).json({
      status: 'ok',
      submissionId: insertResult.rows[0].id,
      createdAt: insertResult.rows[0].created_at,
      enriched: Boolean(geo),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
