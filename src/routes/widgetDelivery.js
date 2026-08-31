const express = require('express');
const fs = require('fs');
const path = require('path');
const { query } = require('../db');

const router = express.Router();

// Public config for a single widget. Small payload, short cache: the
// customer's page fetches this on load, so a title/field edit should show
// up for visitors within a minute, not a day.
router.get('/widgets/:id/config', async (req, res, next) => {
  try {
    const result = await query(
      `SELECT id, type, title, description, fields, button_text, display_options
       FROM widgets WHERE id = $1 AND is_active = true`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Widget not found' });
    }

    const w = result.rows[0];
    res.set('Cache-Control', 'public, max-age=60');
    res.json({
      id: w.id,
      type: w.type,
      title: w.title,
      description: w.description,
      fields: w.fields,
      buttonText: w.button_text,
      displayOptions: w.display_options,
      submitUrl: `${process.env.PUBLIC_BASE_URL || 'http://localhost:3000'}/api/submissions`,
    });
  } catch (err) {
    next(err);
  }
});

// The versioned widget bundle. Bumping WIDGET_BUNDLE_VERSION changes the URL
// (see widget.js route below and index.js), so browsers can cache this
// response essentially forever — a new release simply gets a new URL.
router.get('/widget.js', (req, res) => {
  const bundlePath = path.join(__dirname, '..', 'public', 'widget.js');
  res.set('Content-Type', 'application/javascript; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  fs.createReadStream(bundlePath).pipe(res);
});

module.exports = router;
