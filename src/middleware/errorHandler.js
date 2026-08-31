// Express body-parser throws a SyntaxError for malformed JSON, and emits a
// "PayloadTooLargeError" for oversized bodies. Both must come back as clean
// 4xx JSON, never a bare 500 — that's Requirement/Probe 2.
function jsonParseErrorHandler(err, req, res, next) {
  if (err.type === 'entity.too.large' || err.status === 413) {
    return res.status(413).json({ error: 'Payload too large' });
  }
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ error: 'Malformed JSON body' });
  }
  next(err);
}

function notFoundHandler(req, res) {
  res.status(404).json({ error: 'Not found' });
}

// Last-resort catch-all. Anything that reaches here is a bug, not bad user
// input — but the contract still holds: never leak a stack trace, never
// return anything but JSON.
function finalErrorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  console.error('[unhandled error]', err);
  res.status(500).json({ error: 'Internal server error' });
}

module.exports = { jsonParseErrorHandler, notFoundHandler, finalErrorHandler };
