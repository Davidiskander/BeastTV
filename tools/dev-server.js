#!/usr/bin/env node
/**
 * Local network server for Beast TV + phone QR pairing.
 *   node tools/dev-server.js [port]
 * Then open http://<this-machine-ip>:<port>/ on the TV/browser.
 */
var http = require('http');
var fs = require('fs');
var path = require('path');
var os = require('os');
var proxy = require('./lib/proxy');

var ROOT = path.resolve(__dirname, '..');
var PORT = parseInt(process.argv[2], 10) || 8765;
var pairs = Object.create(null);
var PAIR_TTL_MS = 5 * 60 * 1000;

var MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.map': 'application/json',
  '.woff2': 'font/woff2',
};

function purge() {
  var now = Date.now();
  Object.keys(pairs).forEach(function (k) {
    if (now - pairs[k].at > PAIR_TTL_MS) delete pairs[k];
  });
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    var chunks = [];
    req.on('data', function (c) {
      chunks.push(c);
      if (chunks.reduce(function (n, x) { return n + x.length; }, 0) > 64 * 1024) {
        reject(new Error('Body too large'));
        req.destroy();
      }
    });
    req.on('end', function () {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

function send(res, code, type, body) {
  res.writeHead(code, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(body);
}

function lanAddresses() {
  var nets = os.networkInterfaces();
  var out = [];
  Object.keys(nets).forEach(function (name) {
    nets[name].forEach(function (net) {
      if (net.family === 'IPv4' && !net.internal) out.push(net.address);
    });
  });
  return out;
}

var server = http.createServer(async function (req, res) {
  purge();
  var url = new URL(req.url, 'http://127.0.0.1');

  if (req.method === 'OPTIONS') {
    return send(res, 204, 'text/plain', '');
  }

  if (url.pathname === '/api/pair' && req.method === 'POST') {
    try {
      var raw = await readBody(req);
      var data = JSON.parse(raw || '{}');
      var token = String(data.token || '').toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(token)) {
        return send(res, 400, 'application/json', JSON.stringify({ ok: false, error: 'bad token' }));
      }
      if (!data.server || !data.username || !data.password) {
        return send(res, 400, 'application/json', JSON.stringify({ ok: false, error: 'missing fields' }));
      }
      pairs[token] = {
        at: Date.now(),
        server: String(data.server),
        username: String(data.username),
        password: String(data.password),
      };
      return send(res, 200, 'application/json', JSON.stringify({ ok: true }));
    } catch (err) {
      return send(res, 400, 'application/json', JSON.stringify({ ok: false, error: 'invalid json' }));
    }
  }

  if (url.pathname === '/api/proxy') {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return send(res, 405, 'application/json', JSON.stringify({ ok: false, error: 'method not allowed' }));
    }
    var result = await proxy.proxyRequest(url.searchParams.get('url'), req.headers);
    return proxy.writeProxyResponse(res, result);
  }

  if (url.pathname === '/api/pair' && req.method === 'GET') {
    var t = String(url.searchParams.get('t') || '').toUpperCase();
    var hit = pairs[t];
    if (!hit) return send(res, 204, 'text/plain', '');
    delete pairs[t];
    return send(
      res,
      200,
      'application/json',
      JSON.stringify({
        token: t,
        server: hit.server,
        username: hit.username,
        password: hit.password,
      })
    );
  }

  var rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  var filePath = path.normalize(path.join(ROOT, rel));
  if (!filePath.startsWith(ROOT)) {
    return send(res, 403, 'text/plain', 'Forbidden');
  }
  fs.readFile(filePath, function (err, buf) {
    if (err) return send(res, 404, 'text/plain', 'Not found');
    var ext = path.extname(filePath).toLowerCase();
    send(res, 200, MIME[ext] || 'application/octet-stream', buf);
  });
});

server.listen(PORT, '0.0.0.0', function () {
  console.log('Beast TV dev server on port ' + PORT);
  lanAddresses().forEach(function (ip) {
    console.log('  http://' + ip + ':' + PORT + '/');
  });
  console.log('Open that URL on the TV, then scan the login QR with your phone.');
});
