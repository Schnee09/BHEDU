import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, '..');
const nextBin = path.join(projectDirectory, 'node_modules', 'next', 'dist', 'bin', 'next');
const port = Number.parseInt(process.env.SMOKE_PORT || '3199', 10);
const baseUrl = `http://127.0.0.1:${port}`;
const output = [];

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('SMOKE_PORT must be a valid TCP port');
}

const server = spawn(process.execPath, [nextBin, 'start', '-p', String(port)], {
  cwd: projectDirectory,
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

for (const stream of [server.stdout, server.stderr]) {
  stream.on('data', (chunk) => {
    output.push(chunk.toString());
    if (output.length > 100) output.shift();
  });
}

async function waitUntilReady() {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      throw new Error(`Next.js exited before becoming ready.\n${output.join('')}`);
    }

    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {
      // The server is still starting.
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(`Next.js did not become ready within 60 seconds.\n${output.join('')}`);
}

async function expectHtml(pathname) {
  const response = await fetch(`${baseUrl}${pathname}`);
  assert.equal(response.status, 200, `${pathname} should return 200`);
  assert.match(
    response.headers.get('content-type') || '',
    /^text\/html\b/,
    `${pathname} should return HTML`
  );
  const body = await response.text();
  assert.ok(body.length > 500, `${pathname} should render a non-empty page`);
}

try {
  await waitUntilReady();

  const healthResponse = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthResponse.status, 200, '/api/health should return 200');
  const health = await healthResponse.json();
  assert.equal(health.status, 'ok');
  assert.equal(typeof health.timestamp, 'string');
  assert.equal('database' in health, false, 'public health must not expose database details');
  assert.equal('system' in health, false, 'public health must not expose system details');
  assert.equal('external' in health, false, 'public health must not expose network details');

  await expectHtml('/login');
  await expectHtml('/reset-password');

  console.log('Production smoke checks passed.');
} finally {
  if (server.exitCode === null) {
    server.kill('SIGTERM');
    await Promise.race([
      new Promise((resolve) => server.once('exit', resolve)),
      new Promise((resolve) => setTimeout(resolve, 5_000)),
    ]);
  }

  if (server.exitCode === null) {
    server.kill('SIGKILL');
  }
}
