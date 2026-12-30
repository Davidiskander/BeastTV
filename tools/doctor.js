#!/usr/bin/env node
/**
 * Environment checks for Beast TV platform tooling.
 *
 *   npm run doctor
 *   node tools/doctor.js [--json] [--platform apple|webos|tizen|android|serve]
 */
'use strict';

var path = require('path');
var lib = require('./lib/common');

var PLATFORMS = ['serve', 'apple', 'webos', 'tizen', 'android'];

function check(name, pass, detail, required) {
  return {
    name: name,
    ok: Boolean(pass),
    detail: detail || '',
    required: required !== false,
  };
}

function collect(platform) {
  var checks = [];
  var pkg = lib.readJson('package.json');

  checks.push(
    check(
      'Node.js 18+',
      lib.nodeMajor() >= 18,
      'v' + process.versions.node,
      true
    )
  );
  checks.push(
    check('npm', Boolean(lib.which('npm')), lib.which('npm') || 'not found', true)
  );
  checks.push(
    check(
      'node_modules',
      lib.exists('node_modules'),
      lib.exists('node_modules') ? 'installed' : 'run npm install',
      true
    )
  );
  checks.push(
    check(
      'config.local.js',
      lib.exists('config.local.js'),
      lib.exists('config.local.js')
        ? 'present (gitignored)'
        : 'optional — npm run setup -- --config',
      false
    )
  );
  checks.push(
    check(
      'package name',
      Boolean(pkg.name),
      pkg.name + '@' + pkg.version,
      false
    )
  );

  var want = platform ? [platform] : PLATFORMS;

  if (want.indexOf('serve') !== -1) {
    checks.push(
      check(
        'dev-server.js',
        lib.exists('tools/dev-server.js'),
        'npm run serve',
        true
      )
    );
    var ips = lib.lanIps();
    checks.push(
      check(
        'LAN IPv4',
        ips.length > 0,
        ips.length ? ips.join(', ') : 'no non-loopback IPv4 (QR pairing needs Wi‑Fi)',
        false
      )
    );
  }

  if (want.indexOf('apple') !== -1) {
    var xcode = lib.which('xcodebuild');
    var pod = lib.which('pod');
    checks.push(
      check('macOS', process.platform === 'darwin', process.platform, true)
    );
    checks.push(
      check('Xcode (xcodebuild)', Boolean(xcode), xcode || 'install Xcode', true)
    );
    if (xcode) {
      var ver = lib.runCapture('xcodebuild', ['-version']);
      checks.push(
        check(
          'Xcode version',
          ver.ok,
          (ver.stdout.split('\n')[0] || ver.stderr || 'unknown'),
          false
        )
      );
    }
    checks.push(
      check(
        'Capacitor CLI',
        lib.exists('node_modules/@capacitor/cli'),
        'npx cap',
        true
      )
    );
    checks.push(
      check('ios/ project', lib.exists('ios/App'), 'Capacitor iOS tree', true)
    );
    checks.push(
      check('CocoaPods (optional)', Boolean(pod), pod || 'not required for SPM', false)
    );
  }

  if (want.indexOf('webos') !== -1) {
    var python = lib.which('python3');
    var ares = lib.which('ares-package');
    checks.push(
      check('Python 3', Boolean(python), python || 'needed for webos/build.py', true)
    );
    checks.push(
      check(
        'webOS CLI (ares-package)',
        Boolean(ares),
        ares || 'optional — zip fallback without CLI',
        false
      )
    );
    checks.push(
      check('webos/build.py', lib.exists('webos/build.py'), 'npm run build:webos', true)
    );
  }

  if (want.indexOf('tizen') !== -1) {
    var tizen = lib.which('tizen');
    checks.push(
      check(
        'Tizen CLI',
        Boolean(tizen),
        tizen || 'install Tizen Studio TV extension',
        false
      )
    );
    checks.push(
      check('config.xml', lib.exists('config.xml'), 'Tizen widget manifest', true)
    );
    checks.push(
      check('.tproject', lib.exists('.tproject'), 'tv-samsung-6.0', true)
    );
  }

  if (want.indexOf('android') !== -1) {
    var adb = lib.which('adb');
    checks.push(
      check(
        'Android project',
        lib.exists('android') && lib.exists('android/app'),
        lib.exists('android/app')
          ? 'present'
          : 'scaffold needed — see android/README.md',
        false
      )
    );
    checks.push(
      check('adb', Boolean(adb), adb || 'optional for sideload', false)
    );
  }

  return checks;
}

function printReport(checks, platform) {
  lib.heading(
    'Beast TV doctor' + (platform ? ' — ' + platform : '')
  );
  lib.dim(lib.ROOT);
  console.log('');

  var failed = 0;
  var warned = 0;
  checks.forEach(function (item) {
    if (item.ok) {
      lib.ok(item.name + (item.detail ? ' — ' + item.detail : ''));
    } else if (item.required) {
      failed++;
      lib.fail(item.name + (item.detail ? ' — ' + item.detail : ''));
    } else {
      warned++;
      lib.warn(item.name + (item.detail ? ' — ' + item.detail : ''));
    }
  });

  console.log('');
  if (failed === 0) {
    lib.ok('Ready' + (warned ? ' (' + warned + ' optional note' + (warned === 1 ? '' : 's') + ')' : ''));
  } else {
    lib.fail(failed + ' required check' + (failed === 1 ? '' : 's') + ' failed');
    lib.dim('Fix those, or run: npm run setup');
  }
  return failed === 0 ? 0 : 1;
}

function main() {
  var args = lib.parseArgs(process.argv.slice(2));
  var platform = args.flags.platform || null;
  if (platform && PLATFORMS.indexOf(platform) === -1) {
    console.error('Unknown --platform. Use: ' + PLATFORMS.join('|'));
    process.exit(2);
  }

  var checks = collect(platform);
  if (args.flags.json) {
    console.log(
      JSON.stringify(
        {
          root: lib.ROOT,
          platform: platform,
          checks: checks,
          ok: checks.every(function (c) {
            return c.ok || !c.required;
          }),
        },
        null,
        2
      )
    );
    process.exit(
      checks.every(function (c) {
        return c.ok || !c.required;
      })
        ? 0
        : 1
    );
  }

  process.exit(printReport(checks, platform));
}

main();
