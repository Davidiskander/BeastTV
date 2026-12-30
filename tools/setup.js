#!/usr/bin/env node
/**
 * Interactive / automated setup for Beast TV.
 *
 * Interactive:
 *   npm run setup
 *
 * Non-interactive:
 *   npm run setup -- --yes
 *   npm run setup -- --install
 *   npm run setup -- --config
 *   npm run setup -- --doctor
 *   npm run setup -- --platform serve|apple|webos|webos-hd|tizen|android
 *   npm run setup -- --open-ios
 *   npm run setup -- --port 8765
 */
'use strict';

var readline = require('readline');
var path = require('path');
var lib = require('./lib/common');

var MENU = [
  { key: '1', id: 'bootstrap', label: 'Bootstrap (install deps + local config)' },
  { key: '2', id: 'install', label: 'Install npm dependencies' },
  { key: '3', id: 'config', label: 'Create config.local.js (no secrets)' },
  { key: '4', id: 'doctor', label: 'Run environment doctor' },
  { key: '5', id: 'serve', label: 'Start LAN / QR pair server' },
  { key: '6', id: 'apple', label: 'Build Apple (stage + Cap sync iOS)' },
  { key: '7', id: 'open-ios', label: 'Open iOS project in Xcode' },
  { key: '8', id: 'webos', label: 'Build LG webOS (1080p)' },
  { key: '9', id: 'webos-hd', label: 'Build LG webOS (720p / HD)' },
  { key: 'a', id: 'tizen', label: 'Show Samsung Tizen next steps' },
  { key: 'b', id: 'android', label: 'Show Android / Fire TV next steps' },
  { key: 'q', id: 'quit', label: 'Quit' },
];

function printBanner() {
  lib.heading('Beast TV setup');
  lib.dim('Install, configure, and build for each platform.');
  lib.dim(lib.ROOT);
}

function printMenu() {
  console.log('');
  MENU.forEach(function (item) {
    console.log(
      '  ' +
        lib.paint(lib.c.cyan, item.key) +
        ') ' +
        item.label
    );
  });
  console.log('');
}

function ask(rl, question) {
  return new Promise(function (resolve) {
    rl.question(question, function (answer) {
      resolve(String(answer || '').trim());
    });
  });
}

function actionInstall() {
  lib.heading('Installing dependencies');
  if (!lib.which('npm')) {
    lib.fail('npm not found');
    return false;
  }
  return lib.run('npm', ['install']);
}

function actionConfig(force) {
  lib.heading('Local config');
  try {
    var result = lib.ensureConfigLocal(Boolean(force));
    if (result.created) {
      lib.ok('Created ' + path.basename(result.path) + ' from config.example.js');
      lib.dim('Do not put Xtream credentials here — sign in on device or via QR.');
    } else {
      lib.ok('Already exists: config.local.js');
      lib.dim('Pass --force to overwrite from config.example.js');
    }
    return true;
  } catch (err) {
    lib.fail(err.message);
    return false;
  }
}

function actionDoctor(platform) {
  var args = [];
  if (platform) args.push('--platform', platform);
  return lib.run(process.execPath, [path.join(lib.ROOT, 'tools/doctor.js')].concat(args));
}

function actionBootstrap(forceConfig) {
  var okInstall = actionInstall();
  if (!okInstall) return false;
  var okConfig = actionConfig(forceConfig);
  if (!okConfig) return false;
  lib.heading('Doctor');
  actionDoctor();
  lib.ok('Bootstrap complete');
  lib.dim('Next: npm run serve   or   npm run setup  (pick a platform)');
  return true;
}

function actionServe(port) {
  lib.heading('LAN server');
  var ips = lib.lanIps();
  var p = String(port || 8765);
  if (ips.length) {
    ips.forEach(function (ip) {
      lib.ok('http://' + ip + ':' + p + '/');
      lib.dim('  pair: http://' + ip + ':' + p + '/pair.html');
    });
  } else {
    lib.warn('No LAN IPv4 detected — server will still bind locally');
    lib.ok('http://127.0.0.1:' + p + '/');
  }
  console.log('');
  return lib.run(process.execPath, [path.join(lib.ROOT, 'tools/dev-server.js'), p]);
}

function actionApple() {
  lib.heading('Apple build');
  if (process.platform !== 'darwin') {
    lib.fail('Apple builds require macOS + Xcode');
    return false;
  }
  if (!lib.exists('node_modules')) {
    lib.warn('node_modules missing — installing first');
    if (!actionInstall()) return false;
  }
  actionDoctor('apple');
  return lib.run('npm', ['run', 'build:apple']);
}

function actionOpenIos() {
  lib.heading('Open Xcode');
  if (process.platform !== 'darwin') {
    lib.fail('Requires macOS');
    return false;
  }
  if (!lib.exists('www/index.html')) {
    lib.warn('www/ not staged — running build:apple first');
    if (!actionApple()) return false;
  }
  return lib.run('npm', ['run', 'open:ios']);
}

function actionWebos(hd) {
  lib.heading(hd ? 'webOS build (720p)' : 'webOS build (1080p)');
  if (!lib.which('python3')) {
    lib.fail('python3 required');
    return false;
  }
  actionDoctor('webos');
  return lib.run('npm', ['run', hd ? 'build:webos:hd' : 'build:webos']);
}

function actionTizenGuide() {
  lib.heading('Samsung Tizen');
  actionDoctor('tizen');
  console.log('');
  lib.log('1. Install Tizen Studio + TV extension + a TV certificate');
  lib.log('2. Open this repo (config.xml / .tproject → tv-samsung-6.0)');
  lib.log('3. Run on the emulator, or package a .wgt for a developer-mode TV');
  lib.log('4. Package id: CinemaIPTV.BeastTV');
  lib.dim('Docs: docs/platforms.md');
  return true;
}

function actionAndroidGuide() {
  lib.heading('Android / Google TV / Fire TV');
  actionDoctor('android');
  console.log('');
  lib.log('No full Android app tree is checked in yet.');
  lib.log('1. Scaffold a Capacitor/Cordova leanback shell');
  lib.log('2. Point webDir at staged root assets (see android/README.md)');
  lib.log('3. Enable LEANBACK_LAUNCHER; touchscreen optional');
  lib.log('4. Sideload: adb install -r BeastTV.apk');
  lib.dim('Docs: android/README.md');
  return true;
}

function runAction(id, opts) {
  opts = opts || {};
  switch (id) {
    case 'bootstrap':
      return actionBootstrap(opts.force);
    case 'install':
      return actionInstall();
    case 'config':
      return actionConfig(opts.force);
    case 'doctor':
      return actionDoctor(opts.platform);
    case 'serve':
      return actionServe(opts.port);
    case 'apple':
      return actionApple();
    case 'open-ios':
      return actionOpenIos();
    case 'webos':
      return actionWebos(false);
    case 'webos-hd':
      return actionWebos(true);
    case 'tizen':
      return actionTizenGuide();
    case 'android':
      return actionAndroidGuide();
    case 'quit':
      return true;
    default:
      lib.warn('Unknown action: ' + id);
      return false;
  }
}

function resolveMenuChoice(answer) {
  var lower = String(answer || '').toLowerCase();
  for (var i = 0; i < MENU.length; i++) {
    if (MENU[i].key === lower || MENU[i].id === lower) return MENU[i].id;
  }
  return null;
}

async function interactive(opts) {
  printBanner();
  var rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    while (true) {
      printMenu();
      var answer = await ask(rl, 'Choose an option: ');
      var id = resolveMenuChoice(answer);
      if (!id) {
        lib.warn('Invalid choice');
        continue;
      }
      if (id === 'quit') {
        lib.dim('Bye');
        break;
      }
      var ok = runAction(id, opts);
      if (id === 'serve') break;
      if (!ok) lib.warn('Action finished with errors');
    }
  } finally {
    rl.close();
  }
}

function printHelp() {
  console.log(`Beast TV setup

Usage:
  npm run setup
  npm run setup -- --yes
  npm run setup -- --install
  npm run setup -- --config [--force]
  npm run setup -- --doctor [--platform apple|webos|tizen|android|serve]
  npm run setup -- --platform serve|apple|webos|webos-hd|tizen|android
  npm run setup -- --open-ios
  npm run setup -- --port 8765
  npm run setup -- --help

Flags:
  --yes          Non-interactive bootstrap (install + config + doctor)
  --install      npm install
  --config       Create config.local.js from example
  --force        Overwrite config.local.js
  --doctor       Run tools/doctor.js
  --platform X   Run a platform action
  --open-ios     Open Capacitor iOS in Xcode
  --port N       Port for --platform serve (default 8765)
`);
}

function main() {
  var args = lib.parseArgs(process.argv.slice(2));
  var flags = args.flags;
  var opts = {
    force: Boolean(flags.force),
    port: flags.port || 8765,
    platform: flags.platform || null,
  };

  if (flags.help || flags.h) {
    printHelp();
    process.exit(0);
  }

  var ran = false;
  var ok = true;

  if (flags.yes) {
    ran = true;
    ok = runAction('bootstrap', opts) && ok;
  }
  if (flags.install) {
    ran = true;
    ok = runAction('install', opts) && ok;
  }
  if (flags.config) {
    ran = true;
    ok = runAction('config', opts) && ok;
  }
  if (flags.doctor) {
    ran = true;
    ok = runAction('doctor', opts) && ok;
  }
  if (flags['open-ios']) {
    ran = true;
    ok = runAction('open-ios', opts) && ok;
  }
  if (flags.platform) {
    ran = true;
    ok = runAction(String(flags.platform), opts) && ok;
  }

  if (ran) {
    process.exit(ok ? 0 : 1);
  }

  if (!process.stdin.isTTY) {
    lib.fail('No TTY — pass flags (see --help) or run in a terminal');
    printHelp();
    process.exit(2);
  }

  interactive(opts).catch(function (err) {
    console.error(err);
    process.exit(1);
  });
}

main();
