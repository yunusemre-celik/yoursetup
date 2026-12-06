import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { io as createClient, type Socket } from 'socket.io-client';
import { loadConfig } from '../src/config.js';
import { createDb, type AppDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { attachSocketServer } from '../src/socket.js';

function setupTestServer(rateLimitMax = 50) {
  const config = loadConfig({
    dbPath: ':memory:',
    jwtSecret: 'test-jwt-secret',
    inviteCode: 'secret-invite-42',
    livekitApiKey: 'lk-test-key',
    livekitApiSecret: 'lk-test-secret-0123456789abcdef0123456789',
    livekitPublicUrl: 'wss://rtc.example.com',
    cookieSecure: false,
  });
  const db = createDb(config.dbPath);
  const app = createApp(db, config, { rateLimitMax });
  return { config, db, app };
}

describe('YourSetup Backend API & Realtime', () => {
  const dbsToClose: AppDb[] = [];
  const serversToClose: http.Server[] = [];
  const socketsToClose: Socket[] = [];

  afterEach(async () => {
    for (const s of socketsToClose.splice(0)) {
      s.disconnect();
    }
    for (const srv of serversToClose.splice(0)) {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
    for (const db of dbsToClose.splice(0)) {
      db.close();
    }
  });

  it('rejects registration with invalid invite code and never creates user', async () => {
    const { db, app } = setupTestServer();
    dbsToClose.push(db);

    const res = await request(app).post('/api/auth/register').send({
      username: 'intruder',
      password: 'password123',
      inviteCode: 'wrong-code',
    });

    expect(res.status).toBe(403);
    const count = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
    expect(count).toBe(0);
  });

  it('registers first user as admin, second user as member, and persists session', async () => {
    const { db, app } = setupTestServer();
    dbsToClose.push(db);

    const adminAgent = request.agent(app);
    const r1 = await adminAgent.post('/api/auth/register').send({
      username: 'alex',
      password: 'password123',
      inviteCode: 'secret-invite-42',
    });
    expect(r1.status).toBe(201);
    expect(r1.body.user.isAdmin).toBe(true);

    const meRes = await adminAgent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.username).toBe('alex');

    const memberAgent = request.agent(app);
    const r2 = await memberAgent.post('/api/auth/register').send({
      username: 'ali',
      password: 'password123',
      inviteCode: 'secret-invite-42',
    });
    expect(r2.status).toBe(201);
    expect(r2.body.user.isAdmin).toBe(false);

    // Non-admin cannot create channel
    const forbidden = await memberAgent
      .post('/api/channels')
      .send({ name: 'test', type: 'text' });
    expect(forbidden.status).toBe(403);

    // Admin can create and delete channel
    const created = await adminAgent
      .post('/api/channels')
      .send({ name: 'cs2', type: 'text' });
    expect(created.status).toBe(201);
    expect(created.body.channel.name).toBe('cs2');

    const deleted = await adminAgent.delete(
      `/api/channels/${created.body.channel.id}`
    );
    expect(deleted.status).toBe(200);
  });

  it('enforces rate limiting on auth endpoints', async () => {
    const { db, app } = setupTestServer(3);
    dbsToClose.push(db);

    for (let i = 0; i < 3; i++) {
      const res = await request(app).post('/api/auth/login').send({
        username: 'nope',
        password: 'wrong',
      });
      expect(res.status).toBe(401);
    }

    const blocked = await request(app).post('/api/auth/login').send({
      username: 'nope',
      password: 'wrong',
    });
    expect(blocked.status).toBe(429);
  });

  it('mints LiveKit voice tokens scoped to microphone + screen share (no camera)', async () => {
    const { db, app, config } = setupTestServer();
    dbsToClose.push(db);

    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({
      username: 'alex',
      password: 'password123',
      inviteCode: 'secret-invite-42',
    });

    const channelsRes = await agent.get('/api/channels');
    expect(channelsRes.status).toBe(200);
    const voiceChannel = channelsRes.body.channels.find(
      (c: { type: string }) => c.type === 'voice'
    );
    expect(voiceChannel).toBeDefined();

    const tokenRes = await agent
      .post('/api/voice/token')
      .send({ channelId: voiceChannel.id });
    expect(tokenRes.status).toBe(200);
    expect(tokenRes.body.url).toBe('wss://rtc.example.com');

    const decoded = jwt.verify(
      tokenRes.body.token,
      config.livekitApiSecret
    ) as { video: { canPublishSources: string[]; room: string; roomJoin: boolean } };

    expect(decoded.video.roomJoin).toBe(true);
    expect(decoded.video.room).toBe(`voice-${voiceChannel.id}`);
    expect(decoded.video.canPublishSources).toEqual([
      'microphone',
      'screen_share',
      'screen_share_audio',
    ]);
    expect(decoded.video.canPublishSources).not.toContain('camera');
  });

  it('persists socket messages and cleans up ghost voice users on disconnect', async () => {
    const { db, app, config } = setupTestServer();
    dbsToClose.push(db);

    const server = http.createServer(app);
    const hub = attachSocketServer(server, db, config);
    serversToClose.push(server);

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const reg = await request(baseUrl).post('/api/auth/register').send({
      username: 'alex',
      password: 'password123',
      inviteCode: 'secret-invite-42',
    });
    const cookieHeader = (reg.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

    const channelsRes = await request(baseUrl)
      .get('/api/channels')
      .set('Cookie', cookieHeader);
    const textChannel = channelsRes.body.channels.find(
      (c: { type: string }) => c.type === 'text'
    );
    const voiceChannel = channelsRes.body.channels.find(
      (c: { type: string }) => c.type === 'voice'
    );

    const socket = createClient(baseUrl, {
      extraHeaders: { Cookie: cookieHeader },
      transports: ['websocket'],
    });
    socketsToClose.push(socket);

    await new Promise<void>((resolve, reject) => {
      socket.on('connect', () => resolve());
      socket.on('connect_error', reject);
    });

    // Send a text message and verify persistence
    const ack = await new Promise<{ ok: boolean }>((resolve) => {
      socket.emit(
        'message:send',
        { channelId: textChannel.id, content: 'Selam <script>alert(1)</script>' },
        resolve
      );
    });
    expect(ack.ok).toBe(true);

    const historyRes = await request(baseUrl)
      .get(`/api/channels/${textChannel.id}/messages`)
      .set('Cookie', cookieHeader);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.messages).toHaveLength(1);
    expect(historyRes.body.messages[0].content).toBe(
      'Selam <script>alert(1)</script>'
    );

    // Join voice channel, verify tracked, then disconnect and verify cleanup
    const voiceUpdated = new Promise<Record<number, unknown[]>>((resolve) => {
      socket.once('voice:state', resolve);
    });
    socket.emit('voice:join', { channelId: voiceChannel.id });
    const stateAfterJoin = await voiceUpdated;
    expect(stateAfterJoin[voiceChannel.id]).toHaveLength(1);

    socket.disconnect();
    await new Promise((r) => setTimeout(r, 80));
    expect(hub.getVoiceStateSnapshot()[voiceChannel.id]).toBeUndefined();
  });
});
