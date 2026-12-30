/**
 * Shared helpers for Beast TV setup / doctor tooling.
 */
'use strict';

var fs = require('fs');
var path = require('path');
var os = require('os');
var { spawnSync, execSync } = require('child_process');

var ROOT = path.resolve(__dirname, '../..');

var c = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
};

function colorEnabled() {
  return Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
}

function paint(code, text) {
  return colorEnabled() ? code + text + c.reset : text;
}

function log(msg) {
  console.log(msg);
}

function ok(msg) {
  console.log(paint(c.green, '✓') + ' ' + msg);
}

function warn(msg) {
  console.log(paint(c.yellow, '!') + ' ' + msg);
}

function fail(msg) {
  console.log(paint(c.red, '✗') + ' ' + msg);
}

function heading(msg) {
  console.log('\n' + paint(c.bold, msg));
}

function dim(msg) {
  console.log(paint(c.dim, msg));
}

function which(cmd) {
  try {
    var out = execSync(
      process.platform === 'win32' ? 'where ' + cmd : 'command -v ' + cmd,
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    );
    return out.trim().split(/\r?\n/)[0] || null;
  } catch (_) {
    return null;
  }
}

function run(cmd, args, opts) {
  opts = opts || {};
  var result = spawnSync(cmd, args || [], {
    cwd: opts.cwd || ROOT,
    stdio: opts.stdio || 'inherit',
    env: Object.assign({}, process.env, opts.env || {}),
    shell: opts.shell || false,
  });
  return result.status === 0;
}

function runCapture(cmd, args) {
  var result = spawnSync(cmd, args || [], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return {
    ok: result.status === 0,
    stdout: (result.stdout || '').trim(),
    stderr: (result.stderr || '').trim(),
  };
}

function exists(rel) {
  return fs.existsSync(path.join(ROOT, rel));
}

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

function nodeMajor() {
  return parseInt(process.versions.node.split('.')[0], 10);
}

function lanIps() {
  var nets = os.networkInterfaces();
  var ips = [];
  Object.keys(nets).forEach(function (name) {
    (nets[name] || []).forEach(function (net) {
      if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
    });
  });
  return ips;
}

function ensureConfigLocal(force) {
  var dest = path.join(ROOT, 'config.local.js');
  var src = path.join(ROOT, 'config.example.js');
  if (fs.existsSync(dest) && !force) {
    return { created: false, path: dest };
  }
  if (!fs.existsSync(src)) {
    throw new Error('config.example.js missing');
  }
  fs.copyFileSync(src, dest);
  return { created: true, path: dest };
}

function parseArgs(argv) {
  var out = { _: [], flags: {} };
  for (var i = 0; i < argv.length; i++) {
    var a = argv[i];
    if (a === '--') continue;
    if (a.startsWith('--')) {
      var key = a.slice(2);
      var next = argv[i + 1];
      if (next && !next.startsWith('-')) {
        out.flags[key] = next;
        i++;
      } else {
        out.flags[key] = true;
      }
    } else if (a.startsWith('-') && a.length === 2) {
      out.flags[a.slice(1)] = true;
    } else {
      out._.push(a);
    }
  }
  return out;
}

module.exports = {
  ROOT: ROOT,
  c: c,
  paint: paint,
  log: log,
  ok: ok,
  warn: warn,
  fail: fail,
  heading: heading,
  dim: dim,
  which: which,
  run: run,
  runCapture: runCapture,
  exists: exists,
  readJson: readJson,
  nodeMajor: nodeMajor,
  lanIps: lanIps,
  ensureConfigLocal: ensureConfigLocal,
  parseArgs: parseArgs,
};
