// Local development launcher. No installation of global software, no deployment.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backend = join(root, 'backend');
const windows = process.platform === 'win32';
const docker = windows ? 'docker.exe' : 'docker';
const npm = windows ? 'cmd.exe' : 'npm';
const envFile = join(backend, '.env');
const compose = ['compose', '--env-file', envFile];
let child;
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  stopping = true;
  if (child && child.exitCode === null && child.signalCode === null) child.kill(signal);
});
function checkStop() { if (stopping) throw Error('Stopped by user.'); }
function command(bin, args, { cwd = root, env = process.env, quiet = false, timeout } = {}) {
  checkStop();
  return spawnSync(bin, args, { cwd, env, stdio: quiet ? 'ignore' : 'inherit', timeout, windowsHide: true });
}
function run(bin, args, options, label) {
  const r = command(bin, args, options);
  if (r.error || r.status !== 0) throw Error(`${label} failed. See the message above.`);
}
function npmRun(args, env, label) {
  // Fixed arguments only, never interpolate paths or user input into the shell.
  run(npm, windows ? ['/d', '/s', '/c', ['npm.cmd', ...args].join(' ')] : args, { cwd: backend, env }, label);
}
function openBrowser(url) {
  if (!windows) return;
  const opener = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { stdio: 'ignore', windowsHide: true });
  opener.on('error', () => {});
  opener.unref();
}
async function assertFree(port) {
  await new Promise((ok, reject) => {
    const probe = createServer();
    probe.once('error', () => reject(Error(`Port ${port} is already in use. Close the other Ritm server or use its existing browser tab. Nothing was stopped.`)));
    probe.listen(port, '127.0.0.1', () => probe.close(ok));
  });
}
function isLocalDockerEndpoint(value) {
  return value.startsWith('unix://') || value.startsWith('npipe:////./pipe/') || /^tcp:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(value);
}
async function ensureDocker() {
  if (process.env.DOCKER_HOST && !isLocalDockerEndpoint(process.env.DOCKER_HOST)) throw Error('A remote Docker host is configured. This launcher is local-only.');
  const version = command(docker, ['compose', 'version'], { quiet: true, timeout: 10000 });
  if (version.error || version.status !== 0) throw Error('Docker Desktop with Compose v2 is required: https://docs.docker.com/desktop/setup/install/windows-install/');
  const context = spawnSync(docker, ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 10000 });
  if (context.error || context.status !== 0 || !isLocalDockerEndpoint(context.stdout.trim())) throw Error('Select your local Docker Desktop context before starting Ritm. No remote services were started.');
  if (command(docker, ['info', '--format', '{{.ServerVersion}}'], { quiet: true, timeout: 10000 }).status === 0) return;
  if (!windows) throw Error('Please start Docker and run this launcher again.');
  const candidates = [process.env.ProgramFiles, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs')].filter(Boolean).map(p => join(p, 'Docker', 'Docker', 'Docker Desktop.exe'));
  const desktop = candidates.find(existsSync);
  if (desktop) {
    const app = spawn(desktop, [], { detached: true, stdio: 'ignore' });
    app.on('error', () => {}); app.unref();
  }
  console.log('Waiting for Docker Desktop. If it asks you to finish setup or sign in, follow its own prompts.');
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    await sleep(2500); checkStop();
    if (command(docker, ['info', '--format', '{{.ServerVersion}}'], { quiet: true, timeout: 5000 }).status === 0) return;
  }
  throw Error('Docker did not become ready. Start Docker Desktop, finish setup, then run Ritm-Start.cmd again.');
}

async function main() {
  if (Number(process.versions.node.split('.')[0]) < 22) throw Error('Node.js 22+ is required: https://nodejs.org/en/download/');
  if (!existsSync(join(backend, 'package.json'))) throw Error('Ritm source files are missing.');
  if (!existsSync(envFile)) {
    const password = randomBytes(24).toString('hex');
    writeFileSync(envFile, [
      `POSTGRES_PASSWORD=${password}`, `DATABASE_URL=postgresql://ritm:${password}@127.0.0.1:5432/ritm`,
      `INVITE_SECRET=${randomBytes(32).toString('hex')}`, 'HOST=127.0.0.1', 'PORT=3100', ''
    ].join('\n'), { flag: 'wx', mode: 0o600 });
    console.log('Created local database and invitation credentials.');
  }
  const values = parseEnv(readFileSync(envFile, 'utf8'));
  let db;
  try { db = new URL(values.DATABASE_URL); } catch { throw Error('Invalid local DATABASE_URL in backend/.env.'); }
  // Never run migrations on a remote/user-supplied database via this convenience launcher.
  if (db.protocol !== 'postgresql:' || db.hostname !== '127.0.0.1' || db.port !== '5432' || db.username !== 'ritm' || db.pathname !== '/ritm' || db.search || db.hash || !values.POSTGRES_PASSWORD || decodeURIComponent(db.password) !== values.POSTGRES_PASSWORD || (values.INVITE_SECRET || '').length < 32 || values.POSTGRES_PASSWORD === 'CHANGE_ME' || values.HOST !== '127.0.0.1') {
    throw Error('This launcher only supports the dedicated local Ritm database. Existing settings were not changed. See BACKEND.md for custom configuration.');
  }
  const port = Number(values.PORT || 3100);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid local PORT in backend/.env.');
  const url = `http://127.0.0.1:${port}/`;
  const env = { ...process.env, ...values, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'development' };
  // A local preview must not inherit production origin/frontend overrides from another project.
  delete env.PUBLIC_ORIGIN; delete env.FRONTEND_DIR;
  await assertFree(port);
  await ensureDocker();
  console.log('\n[1/4] Starting PostgreSQL (existing data retained)...');
  run(docker, [...compose, 'up', '-d', '--wait', 'db'], { env }, 'PostgreSQL');
  console.log('\n[2/4] Checking backend dependencies...');
  const stamp = join(backend, 'node_modules', '.ritm-lock.sha256');
  const digest = createHash('sha256').update(readFileSync(join(backend, 'package-lock.json'))).update(process.version).digest('hex');
  if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== digest || !existsSync(join(backend, 'node_modules', '@prisma', 'client', 'package.json'))) {
    npmRun(['ci', '--include=dev', '--no-audit', '--no-fund'], env, 'npm install');
    writeFileSync(stamp, digest);
  }
  console.log('\n[3/4] Updating database and building the backend...');
  npmRun(['run', 'db:deploy'], env, 'Database migration');
  npmRun(['run', 'build'], env, 'Backend build');
  console.log('\n[4/4] Starting Ritm...');
  checkStop();
  child = spawn(process.execPath, ['dist/main.js'], { cwd: backend, env, stdio: 'inherit' });
  let ended = false;
  const exited = new Promise((ok) => {
    child.once('error', e => { ended = true; console.error(e.message); ok(1); });
    child.once('exit', (code, signal) => { ended = true; ok(code ?? (signal ? 1 : 0)); });
  });
  try {
    const deadline = Date.now() + 60000;
    while (!ended && !stopping && Date.now() < deadline) {
      try {
        const response = await fetch(url + 'api/v1/health', { signal: AbortSignal.timeout(1500) });
        if (response.ok && (await response.json()).ok === true && !ended && !stopping) {
          console.log(`\nRITM IS READY: ${url}\nKeep this window open. Ctrl+C stops the web server; your database data stay saved.`);
          openBrowser(url);
          const code = await exited;
          if (code && !stopping) throw Error('The web server exited. See its output above.');
          return;
        }
      } catch (e) { if (ended) throw e; }
      await sleep(500);
    }
    if (!stopping) throw Error('The web server did not become healthy. See its output above.');
  } finally {
    if (!ended) { child.kill(); await exited; }
  }
}
main().catch(e => { if (!stopping) console.error('\nRitm: ' + e.message); process.exitCode = stopping ? 0 : 1; });
