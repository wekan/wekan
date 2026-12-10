'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const name = 'wekan-standalone';
const label = 'fi.wekan.standalone';
const marker = '# wekan-standalone';
const run = (command, args, input) => execFileSync(command, args, {
  encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
});
const xml = value => String(value).replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[c]);
const sh = value => "'" + String(value).replace(/'/g, "'\\''") + "'";
// Cron removes the escape before a percent. End each shell-quoted segment
// first so a backslash in the path cannot absorb cron's escape.
const cronQuote = value => String(value).split('%').map(sh).join('\\%');
const systemdQuote = value => '"' + String(value).replace(/[\\"]/g, '\\$&').replace(/%/g, '%%').replace(/\$/g, '$$$$') + '"';

function commandFor(data) {
  const script = path.join(__dirname, 'run-wekan.cjs');
  for (const value of [data, process.execPath, script]) {
    if (/[\r\n\0]/.test(value)) throw new Error('Service paths cannot contain line breaks.');
  }
  return { executable: process.execPath, script, data };
}

function requireRoot(cmd, data) {
  if (process.getuid() !== 0 || !process.env.SUDO_USER) {
    throw new Error(`Install or remove the boot service from a terminal: sudo env WRITABLE_PATH=${sh(data)} ${sh(cmd.executable)} ${sh(cmd.script)} --install-service (or --remove-service).`);
  }
  const user = process.env.SUDO_USER;
  if (!/^[a-zA-Z0-9_.-]+$/.test(user) || Number(run('/usr/bin/id', ['-u', user])) === 0) {
    throw new Error('The service requires an unprivileged user account.');
  }
  const uid = Number(run('/usr/bin/id', ['-u', user]));
  const gid = Number(run('/usr/bin/id', ['-g', user]));
  return { user, uid, gid };
}

function assertProtected(file) {
  let current = fs.realpathSync(file);
  while (true) {
    const stat = fs.statSync(current);
    if (stat.uid !== 0 || (stat.mode & 0o022)) {
      throw new Error(`Install WeKan in an administrator-owned location before registering it as a system service: ${current}`);
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
}

function systemdUnit(cmd, user) {
  return `[Unit]
Description=WeKan and Caddy
After=network-online.target
Wants=network-online.target

[Service]
User=${user}
Environment=${systemdQuote('WRITABLE_PATH=' + cmd.data)}
ExecStart=${systemdQuote(cmd.executable)} ${systemdQuote(cmd.script)}
Restart=on-failure
AmbientCapabilities=CAP_NET_BIND_SERVICE
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
`;
}

function launchDaemon(cmd, user) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>UserName</key><string>${xml(user)}</string>
<key>RunAtLoad</key><true/>
<key>ProgramArguments</key><array><string>${xml(cmd.executable)}</string><string>${xml(cmd.script)}</string></array>
<key>EnvironmentVariables</key><dict><key>WRITABLE_PATH</key><string>${xml(cmd.data)}</string></dict>
<key>StandardOutPath</key><string>${xml(path.join(cmd.data, 'service.log'))}</string>
<key>StandardErrorPath</key><string>${xml(path.join(cmd.data, 'service.log'))}</string>
</dict></plist>
`;
}

function writeConfig(file, settings, owner) {
  const temp = `${file}.service.${process.pid}`;
  try {
    fs.writeFileSync(temp, JSON.stringify(settings, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    if (owner) fs.chownSync(temp, owner.uid, owner.gid);
    fs.renameSync(temp, file);
  } finally { fs.rmSync(temp, { force: true }); }
}

function enableSystemService(action, cmd, settings, file) {
  const owner = requireRoot(cmd, cmd.data);
  const mac = process.platform === 'darwin';
  const unit = mac ? `/Library/LaunchDaemons/${label}.plist` : `/etc/systemd/system/${name}.service`;
  const disable = () => {
    try {
      if (mac) {
        try { run('/bin/launchctl', ['print', 'system/' + label]); } catch { return; }
        run('/bin/launchctl', ['bootout', 'system/' + label]);
      }
      else run('systemctl', ['disable', '--now', name]);
    } catch (error) {
      if (fs.existsSync(unit)) throw error;
    }
  };
  if (action === 'remove') {
    disable();
    fs.rmSync(unit, { force: true });
    if (!mac) run('systemctl', ['daemon-reload']);
    return 'WeKan startup service removed.';
  }
  assertProtected(cmd.executable);
  assertProtected(cmd.script);
  const dir = fs.lstatSync(cmd.data);
  if (!dir.isDirectory() || dir.uid !== owner.uid || (dir.mode & 0o022)) {
    throw new Error('Use a data directory owned by the account that will run WeKan.');
  }
  if (fs.existsSync(unit)) disable();
  writeConfig(file, settings, owner);
  fs.writeFileSync(unit, mac ? launchDaemon(cmd, owner.user) : systemdUnit(cmd, owner.user), { mode: 0o644 });
  if (mac) run('/bin/launchctl', ['bootstrap', 'system', unit]);
  else {
    run('systemctl', ['daemon-reload']);
    run('systemctl', ['enable', '--now', name]);
  }
  return 'WeKan and Caddy are configured to start at boot.';
}

function manage(action, data, settings, file) {
  const cmd = commandFor(data);
  if (process.platform === 'win32') {
    const script = path.join(__dirname, 'windows-service.ps1');
    return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', script, '-Action', action], Buffer.from(JSON.stringify(settings)).toString('base64')).trim();
  }
  const termux = process.platform === 'android' || process.env.PREFIX?.includes('com.termux');
  if (process.platform === 'darwin' || !termux && process.platform === 'linux' && fs.existsSync('/run/systemd/system')) {
    return enableSystemService(action, cmd, settings, file);
  }
  if (process.getuid() === 0) throw new Error('Configure startup as the regular account that will run WeKan.');
  const install = action === 'install';
  const quote = termux ? sh : cronQuote;
  const invocation = `WRITABLE_PATH=${quote(cmd.data)} ${quote(cmd.executable)} ${quote(cmd.script)} >>${quote(path.join(data, 'service.log'))} 2>&1`;
  if (termux) {
    const boot = path.join(os.homedir(), '.termux', 'boot', name);
    if (install) {
      writeConfig(file, settings);
      fs.mkdirSync(path.dirname(boot), { recursive: true });
      fs.writeFileSync(boot, `#!${process.env.PREFIX || '/data/data/com.termux/files/usr'}/bin/sh\n${invocation}\n`, { mode: 0o700 });
      return 'Termux boot entry installed. Android starts it when the Termux:Boot companion runs.';
    }
    fs.rmSync(boot, { force: true });
  } else {
    let existing;
    try { existing = run('crontab', ['-l']); } catch (error) {
      if (!/no crontab/i.test(String(error.stderr))) throw error;
      existing = '';
    }
    const lines = existing.split('\n').filter(line => line && !line.endsWith(marker));
    if (install) {
      writeConfig(file, settings);
      lines.push(`@reboot ${invocation} ${marker}`);
    }
    run('crontab', ['-'], lines.join('\n') + '\n');
    if (install) return 'WeKan and Caddy are configured to start at boot through cron.';
  }
  return 'WeKan boot entry removed. Stop any running server from its console.';
}

module.exports = { manage, systemdUnit, launchDaemon, cronQuote };
