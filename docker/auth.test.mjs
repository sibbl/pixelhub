import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { get } from 'node:http';
import { devNull } from 'node:os';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const manifest = fileURLToPath(new URL('../compose.yaml', import.meta.url));

function upgradeStatus(url) {
  return new Promise((resolve, reject) => {
    const request = get(url, { headers: {
      Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13',
      'Sec-WebSocket-Key': randomBytes(16).toString('base64'),
    } }, (response) => {
      response.resume();
      resolve(response.statusCode);
    });
    request.on('upgrade', (response, socket) => {
      socket.destroy();
      resolve(response.statusCode);
    });
    request.on('error', reject);
  });
}

for (const [provider, loginHost] of [['google', 'accounts.google.com'], ['github', 'github.com']]) {
  test(`${provider} gates pages, game requests and WebSocket upgrades`, async () => {
    const project = `pixelhub-auth-test-${process.pid}-${provider}`;
    const env = {
      ...process.env, PIXELHUB_HOST: 'office.example.test',
      PIXELHUB_ALLOWED_DOMAIN: provider === 'google' ? 'we-do.ai' : '',
      PIXELHUB_ALLOWED_EMAILS: provider === 'google' ? '' : 'player@example.test',
      OAUTH2_PROXY_PROVIDER: provider, OAUTH2_PROXY_CLIENT_ID: 'test-client', OAUTH2_PROXY_CLIENT_SECRET: 'test-secret',
      OAUTH2_PROXY_COOKIE_SECRET: randomBytes(32).toString('base64url'),
    };
    const docker = (...args) => execFileSync('docker', args, { env, encoding: 'utf8' }).trim();
    const compose = (...args) => docker('compose', '--env-file', devNull, '-p', project, '-f', manifest, ...args);
    const { services } = JSON.parse(compose('config', '--format', 'json'));
    assert.equal(services.gateway.environment.OAUTH2_PROXY_EMAIL_DOMAINS, env.PIXELHUB_ALLOWED_DOMAIN);
    assert.deepEqual(services.client.ports ?? [], []);
    assert.deepEqual(services.server.ports ?? [], []);
    assert.deepEqual(services.gateway.ports.map((port) => port.host_ip), ['127.0.0.1']);

    let container;
    try {
      container = compose('run', '-d', '--no-deps', '-p', '127.0.0.1::4180', 'gateway');
      const origin = 'http://' + docker('port', container, '4180/tcp');
      for (let attempt = 0; attempt < 50; attempt++) {
        if (await fetch(origin + '/ping').then((response) => response.ok).catch(() => false)) break;
        await setTimeout(100);
      }
      for (const path of ['/', '/assets/game.js']) {
        const response = await fetch(origin + path, { redirect: 'manual' });
        assert.equal(response.status, 302);
        const login = new URL(response.headers.get('location'));
        assert.equal(login.origin, 'https://' + loginHost);
        assert.equal(login.searchParams.get('redirect_uri'), 'https://office.example.test/oauth2/callback');
        assert.equal(login.searchParams.get('code_challenge_method'), 'S256');
      }
      for (const [method, path] of [
        ['GET', '/colyseus/kart/status'],
        ['POST', '/colyseus/matchmake/joinOrCreate/world'],
        ['POST', '/colyseus/matchmake/joinOrCreate/kart'],
      ]) {
        const response = await fetch(origin + path, { method, redirect: 'manual' });
        assert.equal(response.status, 401, method + ' ' + path);
      }
      assert.equal(await upgradeStatus(origin + '/colyseus/process/room'), 401);
    } finally {
      if (container) docker('rm', '-f', container);
      compose('down', '--remove-orphans', '--volumes');
    }
  });
}
