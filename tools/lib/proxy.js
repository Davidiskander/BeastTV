/**
 * Same-origin fetch proxy for the LAN / desktop server.
 * Browsers cannot call most Xtream panels directly (no CORS headers).
 */
'use strict';

var USER_AGENT =
  'Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/5.0 Chrome/91.0.4472.77 TV Safari/537.36';
var FETCH_TIMEOUT_MS = 60000;
var MAX_URL_LENGTH = 4096;

function parseTarget(raw) {
  var value = String(raw || '').trim();
  if (!value) return { ok: false, status: 400, error: 'missing url' };
  if (value.length > MAX_URL_LENGTH) {
    return { ok: false, status: 400, error: 'url too long' };
  }
  var parsed;
  try {
    parsed = new URL(value);
  } catch (e) {
    return { ok: false, status: 400, error: 'invalid url' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, status: 400, error: 'unsupported protocol' };
  }
  if (!parsed.hostname) {
    return { ok: false, status: 400, error: 'missing host' };
  }
  if (parsed.pathname === '/api/proxy') {
    return { ok: false, status: 400, error: 'invalid url' };
  }
  return { ok: true, url: parsed.toString() };
}

function copyHeader(from, to, name) {
  var value = from.get ? from.get(name) : from[name];
  if (value) to[name] = value;
}

async function proxyRequest(targetUrl, clientHeaders) {
  var parsed = parseTarget(targetUrl);
  if (!parsed.ok) return parsed;

  var headers = {
    Accept: '*/*',
    'User-Agent': USER_AGENT,
  };
  if (clientHeaders && clientHeaders.range) headers.Range = String(clientHeaders.range);
  var authorization = clientHeaders && (clientHeaders.authorization || clientHeaders.Authorization);
  if (authorization) headers.Authorization = String(authorization);

  var controller = new AbortController();
  var timer = setTimeout(function () {
    controller.abort();
  }, FETCH_TIMEOUT_MS);

  try {
    var upstream = await fetch(parsed.url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: headers,
    });
    return { ok: true, upstream: upstream };
  } catch (err) {
    var aborted = err && (err.name === 'AbortError' || err.code === 'ABORT_ERR');
    return {
      ok: false,
      status: aborted ? 504 : 502,
      error: aborted ? 'upstream timeout' : 'upstream fetch failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

function writeProxyResponse(res, result) {
  if (!result.ok) {
    var body = JSON.stringify({ ok: false, error: result.error });
    res.writeHead(result.status || 502, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(body);
    return;
  }

  var upstream = result.upstream;
  var outHeaders = {
    'Cache-Control': 'no-store',
  };
  copyHeader(upstream.headers, outHeaders, 'content-type');
  copyHeader(upstream.headers, outHeaders, 'content-length');
  copyHeader(upstream.headers, outHeaders, 'content-range');
  copyHeader(upstream.headers, outHeaders, 'accept-ranges');
  if (!outHeaders['content-type']) {
    outHeaders['content-type'] = 'application/octet-stream';
  }

  res.writeHead(upstream.status, outHeaders);

  if (!upstream.body) {
    res.end();
    return;
  }

  var { Readable } = require('stream');
  var nodeStream = Readable.fromWeb(upstream.body);
  nodeStream.on('error', function () {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end();
  });
  nodeStream.pipe(res);
}

module.exports = {
  USER_AGENT: USER_AGENT,
  parseTarget: parseTarget,
  proxyRequest: proxyRequest,
  writeProxyResponse: writeProxyResponse,
};
