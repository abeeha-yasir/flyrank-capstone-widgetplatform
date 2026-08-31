const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { query } = require('../db');

const router = express.Router();
router.use(requireAuth);

// Raw submissions, tenant-scoped, optionally filtered to one widget.
router.get('/submissions', async (req, res, next) => {
  try {
    const { widgetId, limit = 50, offset = 0 } = req.query;

    const params = [req.tenantId];
    let where = 'tenant_id = $1';
    if (widgetId) {
      params.push(widgetId);
      where += ` AND widget_id = $${params.length}`;
    }
    params.push(Number(limit) || 50, Number(offset) || 0);

    const result = await query(
      `SELECT id, widget_id, data, ip, geo_country, geo_city, geo_provider, spam_flag, created_at
       FROM submissions
       WHERE ${where}
       ORDER BY created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

// Aggregate stats: counts over time, per-widget totals, geo breakdown —
// all tenant-scoped.
router.get('/stats', async (req, res, next) => {
  try {
    const [byDay, byWidget, byGeo, total] = await Promise.all([
      query(
        `SELECT date_trunc('day', created_at) AS day, count(*)::int AS count
         FROM submissions WHERE tenant_id = $1
         GROUP BY 1 ORDER BY 1 DESC LIMIT 30`,
        [req.tenantId]
      ),
      query(
        `SELECT w.id AS widget_id, w.title, count(s.id)::int AS submission_count
         FROM widgets w
         LEFT JOIN submissions s ON s.widget_id = w.id
         WHERE w.tenant_id = $1
         GROUP BY w.id, w.title
         ORDER BY submission_count DESC`,
        [req.tenantId]
      ),
      query(
        `SELECT coalesce(geo_country, 'Unknown') AS country, count(*)::int AS count
         FROM submissions WHERE tenant_id = $1
         GROUP BY 1 ORDER BY 2 DESC LIMIT 20`,
        [req.tenantId]
      ),
      query('SELECT count(*)::int AS total FROM submissions WHERE tenant_id = $1', [req.tenantId]),
    ]);

    res.json({
      total: total.rows[0].total,
      byDay: byDay.rows,
      byWidget: byWidget.rows,
      byGeo: byGeo.rows,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
