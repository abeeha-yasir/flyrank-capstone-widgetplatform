const jwt = require('jsonwebtoken');

// Every authenticated route runs through this. It never trusts a tenantId
// from the request body or query string — the only source of truth is the
// signed token, which is what makes tenant isolation enforceable rather
// than just "trusted".
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Missing or malformed Authorization header' });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.tenantId = payload.tenantId;
    req.tenantEmail = payload.email;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

module.exports = { requireAuth };
