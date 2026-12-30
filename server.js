'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 5173;

const FILES = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/styles.css', 'styles.css'],
  ['/app.js', 'app.js'],
  ['/converter.js', 'converter.js'],
  ['/favicon.svg', 'favicon.svg'],
  ['/vendor/jszip.min.js', 'vendor/jszip.min.js']
]);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml'
};

const server = http.createServer(async function (req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end('Method not allowed');
    return;
  }

  let pathname;
  try {
    pathname = new URL(req.url, 'http://localhost').pathname;
  } catch (error) {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }

  const relative = FILES.get(pathname);
  if (!relative) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  try {
    const data = await fs.readFile(path.join(ROOT, relative));
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(relative)] || 'application/octet-stream',
      'Content-Length': data.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Could not read file');
  }
});

server.on('error', function (error) {
  if (error.code === 'EADDRINUSE') {
    console.error('Port ' + PORT + ' is in use. Start with another port, for example: PORT=5174 npm start');
  } else {
    console.error(error.message);
  }
  process.exitCode = 1;
});

server.listen(PORT, '127.0.0.1', function () {
  console.log('unmrpack is running at http://localhost:' + PORT);
});
