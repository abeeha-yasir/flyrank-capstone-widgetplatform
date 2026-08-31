// Serves test-site/ on its own port so it's a genuinely different origin
// than the API (localhost:3000). Zero dependencies beyond Node's http.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.TEST_SITE_PORT || 5500;
const ROOT = path.join(__dirname, '..', 'test-site');

const server = http.createServer((req, res) => {
  const filePath = path.join(ROOT, req.url === '/' ? 'index.html' : req.url);
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`[test-site] serving http://localhost:${PORT} (a different origin than the API)`);
});
