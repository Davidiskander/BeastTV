'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { parseTarget, proxyRequest, writeProxyResponse } = require('../tools/lib/proxy');

function listen(server) {
  return new Promise(function (resolve) {
    server.listen(0, '127.0.0.1', function () {
      resolve(server.address().port);
    });
  });
}

function close(server) {
  return new Promise(function (resolve, reject) {
    server.close(function (err) {
      if (err) reject(err);
      else resolve();
    });
  });
}

describe('LAN Xtream proxy', () => {
  it('accepts http(s) targets and rejects other schemes', () => {
    assert.equal(parseTarget('http://provider.test:8080/player_api.php').ok, true);
    assert.equal(parseTarget('https://provider.test/list.m3u').ok, true);
    assert.equal(parseTarget('file:///etc/passwd').ok, false);
    assert.equal(parseTarget('').ok, false);
    assert.equal(parseTarget('http://127.0.0.1:8765/api/proxy?url=http://x').ok, false);
  });

  describe('streaming', () => {
    let upstream;
    let proxyServer;
    let upstreamPort;
    let proxyPort;

    before(async () => {
      upstream = http.createServer(function (req, res) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            user_info: { auth: 1 },
            path: req.url,
            authorization: req.headers.authorization || '',
          })
        );
      });
      upstreamPort = await listen(upstream);

      proxyServer = http.createServer(async function (req, res) {
        const url = new URL(req.url, 'http://127.0.0.1');
        const result = await proxyRequest(url.searchParams.get('url'), req.headers);
        writeProxyResponse(res, result);
      });
      proxyPort = await listen(proxyServer);
    });

    after(async () => {
      await close(proxyServer);
      await close(upstream);
    });

    it('returns a provider response that omitted CORS headers', async () => {
      const target = 'http://127.0.0.1:' + upstreamPort + '/player_api.php?username=demo';
      const res = await fetch(
        'http://127.0.0.1:' + proxyPort + '/api/proxy?url=' + encodeURIComponent(target)
      );
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.user_info.auth, 1);
      assert.match(body.path, /username=demo/);
    });

    it('forwards Authorization to the provider', async () => {
      const target = 'http://127.0.0.1:' + upstreamPort + '/get.php?type=m3u';
      const res = await fetch(
        'http://127.0.0.1:' + proxyPort + '/api/proxy?url=' + encodeURIComponent(target),
        { headers: { Authorization: 'Basic dGVzdDpzZWNyZXQ=' } }
      );
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.authorization, 'Basic dGVzdDpzZWNyZXQ=');
    });
  });
});
