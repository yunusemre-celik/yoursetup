import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createRequire } from 'node:module';
import { describe, expect, it, afterEach } from 'vitest';
import request from 'supertest';
import { io as createClient, type Socket } from 'socket.io-client';
import { loadConfig } from '../src/config.js';
import { createDb, type AppDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { attachSocketServer, extractYouTubeVideoId, type RealtimeHub } from '../src/socket.js';
import { isPrivateOrReservedIp } from '../src/routes/linkPreview.js';
import {
  extractMyInstantsResults,
  parseMyInstantsAudioUrl,
  parseMyInstantsPageUrl,
} from '../src/routes/soundboard.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

function setupTestServer(overrides?: { dbPath?: string; rateLimitMax?: number }) {
  const config = loadConfig({
    dbPath: overrides?.dbPath ?? ':memory:',
    jwtSecret: 'test-jwt-secret',
    inviteCode: 'secret-invite-42',
    livekitApiKey: 'lk-test-key',
    livekitApiSecret: 'lk-test-secret-0123456789abcdef0123456789',
    livekitPublicUrl: 'wss://rtc.example.com',
    cookieSecure: false,
  });
  const db = createDb(config.dbPath, config.inviteCode);
  let hub: RealtimeHub | null = null;
  const app = createApp(db, config, {
    rateLimitMax: overrides?.rateLimitMax ?? 100,
    onChannelsChanged: () => hub?.broadcastChannels(),
    onUsersChanged: () => hub?.broadcastUsers(),
    onMessageUpdated: (m) => hub?.broadcastMessageUpdate(m),
    onMessageDeleted: (p) => hub?.broadcastMessageDelete(p),
    onReactionUpdated: (p) => hub?.broadcastReactionUpdate(p),
    onSoundboardChanged: () => hub?.broadcastSoundboard(),
    onPollsChanged: (channelId) => hub?.broadcastPolls(channelId),
  });
  const attach = (server: http.Server) => {
    hub = attachSocketServer(server, db, config);
    return hub;
  };
  return { config, db, app, attach };
}

async function registerUser(
  appOrUrl: Parameters<typeof request>[0],
  username: string,
  password = 'password123',
  inviteCode = 'secret-invite-42'
) {
  const agent = request.agent(appOrUrl);
  const res = await agent.post('/api/auth/register').send({
    username,
    password,
    inviteCode,
  });
  return { agent, res };
}

function makeValidMp3Buffer(size = 64): Buffer {
  const buf = Buffer.alloc(size, 0);
  buf[0] = 0x49; // 'I'
  buf[1] = 0x44; // 'D'
  buf[2] = 0x33; // '3'
  return buf;
}

function makeValidWavBuffer(size = 64): Buffer {
  const buf = Buffer.alloc(size, 0);
  buf.write('RIFF', 0, 'ascii');
  buf.write('WAVE', 8, 'ascii');
  return buf;
}

describe('YourSetup v2 Backend Features (TDD)', () => {
  const dbsToClose: AppDb[] = [];
  const serversToClose: http.Server[] = [];
  const socketsToClose: Socket[] = [];
  const tempDirsToClean: string[] = [];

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
    for (const dir of tempDirsToClean.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('safely migrates a legacy v1 SQLite database in place without data loss', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hz-migrate-'));
    tempDirsToClean.push(tmpDir);
    const dbFile = path.join(tmpDir, 'legacy.db');

    // Create v1 schema manually
    const legacy = new DatabaseSync(dbFile);
    legacy.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        avatar_color TEXT NOT NULL,
        is_admin INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE channels (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('text', 'voice')),
        position INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO users (username, password_hash, avatar_color, is_admin)
        VALUES ('olduser', 'salt:hash', '#5865F2', 1);
      INSERT INTO channels (name, type, position) VALUES ('genel', 'text', 0);
      INSERT INTO messages (channel_id, user_id, content) VALUES (1, 1, 'eski mesaj');
    `);
    legacy.close();

    // Open with createDb -> should migrate cleanly and be idempotent
    const migrated = createDb(dbFile, 'migrated-invite');
    dbsToClose.push(migrated);

    const userRow = migrated
      .prepare('SELECT username, display_name, status, custom_status FROM users WHERE username = ?')
      .get('olduser') as { username: string; display_name: string | null; status: string; custom_status: string };
    expect(userRow.username).toBe('olduser');
    expect(userRow.display_name).toBeNull();
    expect(userRow.status).toBe('online');
    expect(userRow.custom_status).toBe('');

    const msgRow = migrated
      .prepare('SELECT content, reply_to_id, edited_at, pinned FROM messages WHERE id = 1')
      .get() as { content: string; reply_to_id: number | null; edited_at: string | null; pinned: number };
    expect(msgRow.content).toBe('eski mesaj');
    expect(msgRow.reply_to_id).toBeNull();
    expect(msgRow.edited_at).toBeNull();
    expect(msgRow.pinned).toBe(0);

    const inviteRow = migrated
      .prepare("SELECT value FROM settings WHERE key = 'invite_code'")
      .get() as { value: string };
    expect(inviteRow.value).toBe('migrated-invite');

    // Verify new tables exist
    for (const tbl of ['reactions', 'dm_messages', 'soundboard', 'settings']) {
      const exists = migrated
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?")
        .get(tbl);
      expect(exists).toBeDefined();
    }
  });

  it('updates user profile (displayName, avatarColor, status, customStatus) with validation', async () => {
    const { db, app } = setupTestServer();
    dbsToClose.push(db);

    const { agent, res: reg } = await registerUser(app, 'alex');
    expect(reg.body.user.displayName).toBe('alex');
    expect(reg.body.user.status).toBe('online');
    expect(reg.body.user.customStatus).toBe('');

    // Invalid status rejected
    const badStatus = await agent
      .patch('/api/auth/profile')
      .send({ status: 'invisible' });
    expect(badStatus.status).toBe(400);

    // Invalid hex color rejected
    const badColor = await agent
      .patch('/api/auth/profile')
      .send({ avatarColor: 'red' });
    expect(badColor.status).toBe(400);

    // Valid update succeeds
    const ok = await agent.patch('/api/auth/profile').send({
      displayName: 'Alex Rivera',
      avatarColor: '#EB459E',
      status: 'dnd',
      customStatus: 'CS2 oynuyor',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.user.displayName).toBe('Alex Rivera');
    expect(ok.body.user.avatarColor).toBe('#EB459E');
    expect(ok.body.user.status).toBe('dnd');
    expect(ok.body.user.customStatus).toBe('CS2 oynuyor');

    // Persisted on /me
    const me = await agent.get('/api/auth/me');
    expect(me.body.user.displayName).toBe('Alex Rivera');
    expect(me.body.user.status).toBe('dnd');
  });

  it('allows admin to rename channels and forbids non-admin', async () => {
    const { db, app } = setupTestServer();
    dbsToClose.push(db);

    const { agent: admin } = await registerUser(app, 'admin1');
    const { agent: member } = await registerUser(app, 'member1');

    const channelsRes = await admin.get('/api/channels');
    const textChannel = channelsRes.body.channels.find((c: { type: string }) => c.type === 'text');

    const forbidden = await member
      .patch(`/api/channels/${textChannel.id}`)
      .send({ name: 'hacked' });
    expect(forbidden.status).toBe(403);

    const renamed = await admin
      .patch(`/api/channels/${textChannel.id}`)
      .send({ name: 'Yeni Genel' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.channel.name).toBe('yeni-genel');
  });

  it('supports message edit, delete, pin, reactions, search, and reply via REST & Socket', async () => {
    const { db, app, attach } = setupTestServer();
    dbsToClose.push(db);

    const server = http.createServer(app);
    attach(server);
    serversToClose.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const { agent: admin, res: adminReg } = await registerUser(baseUrl, 'admin1');
    const { agent: member, res: memberReg } = await registerUser(baseUrl, 'member1');
    const adminCookie = (adminReg.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    const memberCookie = (memberReg.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

    const channelsRes = await admin.get('/api/channels');
    const textChannel = channelsRes.body.channels.find((c: { type: string }) => c.type === 'text');

    const adminSocket = createClient(baseUrl, {
      extraHeaders: { Cookie: adminCookie },
      transports: ['websocket'],
    });
    const memberSocket = createClient(baseUrl, {
      extraHeaders: { Cookie: memberCookie },
      transports: ['websocket'],
    });
    socketsToClose.push(adminSocket, memberSocket);
    await Promise.all([
      new Promise<void>((r) => adminSocket.on('connect', r)),
      new Promise<void>((r) => memberSocket.on('connect', r)),
    ]);

    // Send first message as member
    const ack1 = await new Promise<{ ok: boolean; message: { id: number } }>((resolve) => {
      memberSocket.emit(
        'message:send',
        { channelId: textChannel.id, content: 'Merhaba arkadaslar' },
        resolve
      );
    });
    expect(ack1.ok).toBe(true);
    const msg1Id = ack1.message.id;

    // Reply to first message as admin
    const ack2 = await new Promise<{ ok: boolean; message: { id: number; replyToId: number; replyTo: { id: number; content: string } } }>((resolve) => {
      adminSocket.emit(
        'message:send',
        { channelId: textChannel.id, content: 'Selam hosgeldin', replyToId: msg1Id },
        resolve
      );
    });
    expect(ack2.ok).toBe(true);
    expect(ack2.message.replyToId).toBe(msg1Id);
    expect(ack2.message.replyTo.id).toBe(msg1Id);
    expect(ack2.message.replyTo.content).toBe('Merhaba arkadaslar');

    // Non-author (even admin) cannot edit member's message
    const editForbidden = await admin
      .patch(`/api/messages/${msg1Id}`)
      .send({ content: 'Admin degistirdi' });
    expect(editForbidden.status).toBe(403);

    // Author can edit
    const edited = await member
      .patch(`/api/messages/${msg1Id}`)
      .send({ content: 'Merhaba arkadaslar duzenlendi' });
    expect(edited.status).toBe(200);
    expect(edited.body.message.content).toBe('Merhaba arkadaslar duzenlendi');
    expect(edited.body.message.editedAt).toBeTruthy();

    // Pin toggle
    const pinned = await admin.post(`/api/messages/${msg1Id}/pin`);
    expect(pinned.status).toBe(200);
    expect(pinned.body.message.pinned).toBe(true);

    // Filter pinned=1
    const pinnedList = await member.get(`/api/channels/${textChannel.id}/messages?pinned=1`);
    expect(pinnedList.status).toBe(200);
    expect(pinnedList.body.messages).toHaveLength(1);
    expect(pinnedList.body.messages[0].id).toBe(msg1Id);

    // Search ?q=hosgeldin
    const searchList = await member.get(`/api/channels/${textChannel.id}/messages?q=hosgeldin`);
    expect(searchList.status).toBe(200);
    expect(searchList.body.messages).toHaveLength(1);
    expect(searchList.body.messages[0].id).toBe(ack2.message.id);

    // Reaction toggle (add then remove)
    const react1 = await admin
      .post(`/api/messages/${msg1Id}/reactions`)
      .send({ emoji: '🔥' });
    expect(react1.status).toBe(200);
    expect(react1.body.reactions).toEqual([{ emoji: '🔥', userIds: [adminReg.body.user.id] }]);

    const react2 = await admin
      .post(`/api/messages/${msg1Id}/reactions`)
      .send({ emoji: '🔥' });
    expect(react2.status).toBe(200);
    expect(react2.body.reactions).toEqual([]);

    // Non-author non-admin cannot delete admin's message
    const delForbidden = await member.delete(`/api/messages/${ack2.message.id}`);
    expect(delForbidden.status).toBe(403);

    // Admin can delete member's message
    const delOk = await admin.delete(`/api/messages/${msg1Id}`);
    expect(delOk.status).toBe(200);
    expect(delOk.body.ok).toBe(true);
  });

  it('delivers DMs strictly to sender and receiver only and returns DM history', async () => {
    const { db, app, attach } = setupTestServer();
    dbsToClose.push(db);

    const server = http.createServer(app);
    attach(server);
    serversToClose.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const { agent: aliceAgent, res: aliceReg } = await registerUser(baseUrl, 'alice');
    const { res: bobReg } = await registerUser(baseUrl, 'bob');
    const { res: eveReg } = await registerUser(baseUrl, 'eve');

    const aliceCookie = (aliceReg.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    const bobCookie = (bobReg.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    const eveCookie = (eveReg.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

    const aliceSocket = createClient(baseUrl, { extraHeaders: { Cookie: aliceCookie }, transports: ['websocket'] });
    const bobSocket = createClient(baseUrl, { extraHeaders: { Cookie: bobCookie }, transports: ['websocket'] });
    const eveSocket = createClient(baseUrl, { extraHeaders: { Cookie: eveCookie }, transports: ['websocket'] });
    socketsToClose.push(aliceSocket, bobSocket, eveSocket);

    await Promise.all([
      new Promise<void>((r) => aliceSocket.on('connect', r)),
      new Promise<void>((r) => bobSocket.on('connect', r)),
      new Promise<void>((r) => eveSocket.on('connect', r)),
    ]);

    let eveReceived = false;
    eveSocket.on('dm:new', () => {
      eveReceived = true;
    });

    const bobDmPromise = new Promise<{ content: string; senderId: number; receiverId: number }>((resolve) => {
      bobSocket.once('dm:new', resolve);
    });
    const aliceDmPromise = new Promise<{ content: string }>((resolve) => {
      aliceSocket.once('dm:new', resolve);
    });

    aliceSocket.emit('dm:send', {
      receiverId: bobReg.body.user.id,
      content: 'Gizli mesaj',
    });

    const [bobDm, aliceDm] = await Promise.all([bobDmPromise, aliceDmPromise]);
    await new Promise((r) => setTimeout(r, 80));

    expect(bobDm.content).toBe('Gizli mesaj');
    expect(aliceDm.content).toBe('Gizli mesaj');
    expect(eveReceived).toBe(false);

    // Fetch DM history via REST
    const history = await aliceAgent.get(`/api/dms/${bobReg.body.user.id}`);
    expect(history.status).toBe(200);
    expect(history.body.messages).toHaveLength(1);
    expect(history.body.messages[0].content).toBe('Gizli mesaj');
    expect(history.body.messages[0].senderUsername).toBe('alice');
  });

  it('validates soundboard uploads (magic bytes, 250KB cap, 20-sound cap), streams safely, and guards soundboard:play', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hz-sound-'));
    tempDirsToClean.push(tmpDir);
    const dbFile = path.join(tmpDir, 'test.db');

    const { db, app, attach } = setupTestServer({ dbPath: dbFile });
    dbsToClose.push(db);

    const server = http.createServer(app);
    attach(server);
    serversToClose.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const { agent: admin, res: adminReg } = await registerUser(baseUrl, 'admin1');
    const { agent: member } = await registerUser(baseUrl, 'member1');

    // Reject non-audio payload (HTML/script disguised as base64)
    const badMagic = await admin.post('/api/soundboard').send({
      name: 'evil',
      dataBase64: Buffer.from('<script>alert(1)</script>').toString('base64'),
    });
    expect(badMagic.status).toBe(400);

    // Reject > 250KB (256000 bytes)
    const oversized = makeValidMp3Buffer(260_000);
    const tooBig = await admin.post('/api/soundboard').send({
      name: 'huge',
      dataBase64: oversized.toString('base64'),
    });
    expect(tooBig.status).toBe(413);

    // Upload valid MP3
    const validMp3 = makeValidMp3Buffer(1024);
    const uploaded = await admin.post('/api/soundboard').send({
      name: 'Airhorn',
      dataBase64: validMp3.toString('base64'),
    });
    expect(uploaded.status).toBe(201);
    expect(uploaded.body.sound.name).toBe('Airhorn');
    const soundId = uploaded.body.sound.id;

    // Stream audio with safe headers
    const audioRes = await member.get(`/api/soundboard/${soundId}/audio`);
    expect(audioRes.status).toBe(200);
    expect(audioRes.headers['content-type']).toContain('audio/mpeg');
    expect(audioRes.headers['x-content-type-options']).toBe('nosniff');

    // Non-uploader non-admin cannot delete
    const delForbidden = await member.delete(`/api/soundboard/${soundId}`);
    expect(delForbidden.status).toBe(403);

    // Upload 19 more valid WAVs -> total 20 -> 21st rejected with 400
    const wavB64 = makeValidWavBuffer(128).toString('base64');
    for (let i = 0; i < 19; i++) {
      const r = await admin.post('/api/soundboard').send({
        name: `sfx-${i}`,
        dataBase64: wavB64,
      });
      expect(r.status).toBe(201);
    }
    const capHit = await admin.post('/api/soundboard').send({
      name: 'sfx-overflow',
      dataBase64: wavB64,
    });
    expect(capHit.status).toBe(400);

    // Delete first sound succeeds
    const delOk = await admin.delete(`/api/soundboard/${soundId}`);
    expect(delOk.status).toBe(200);

    // soundboard:play requires sender to be in voice channel
    const adminCookie = (adminReg.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    const channelsRes = await admin.get('/api/channels');
    const voiceChannel = channelsRes.body.channels.find((c: { type: string }) => c.type === 'voice');

    const socket = createClient(baseUrl, { extraHeaders: { Cookie: adminCookie }, transports: ['websocket'] });
    socketsToClose.push(socket);
    await new Promise<void>((r) => socket.on('connect', r));

    let playedCount = 0;
    socket.on('soundboard:played', () => {
      playedCount++;
    });

    // Not in voice -> ignored
    socket.emit('soundboard:play', { channelId: voiceChannel.id, builtinId: 'airhorn' });
    await new Promise((r) => setTimeout(r, 80));
    expect(playedCount).toBe(0);

    // Join voice -> broadcasts soundboard:played
    const playedPromise = new Promise<{ channelId: number; builtinId: string; username: string }>((resolve) => {
      socket.once('soundboard:played', resolve);
    });
    socket.emit('voice:join', { channelId: voiceChannel.id });
    await new Promise((r) => setTimeout(r, 50));
    socket.emit('soundboard:play', { channelId: voiceChannel.id, builtinId: 'airhorn' });
    const played = await playedPromise;
    expect(played.channelId).toBe(voiceChannel.id);
    expect(played.builtinId).toBe('airhorn');
    expect(played.username).toBe('admin1');
  });

  it('blocks SSRF private/loopback/metadata IPs in link-preview validator and route', async () => {
    // Direct unit tests on exported IP validator
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('172.31.255.254')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.1')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('0.0.0.0')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('fc00::1')).toBe(true);
    expect(isPrivateOrReservedIp('fd12:3456::1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:169.254.169.254')).toBe(true);

    // Public IPs allowed
    expect(isPrivateOrReservedIp('1.1.1.1')).toBe(false);
    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);
    expect(isPrivateOrReservedIp('172.32.0.1')).toBe(false);
    expect(isPrivateOrReservedIp('2606:4700:4700::1111')).toBe(false);

    const { db, app } = setupTestServer();
    dbsToClose.push(db);
    const { agent } = await registerUser(app, 'alex');

    for (const badUrl of [
      'file:///etc/passwd',
      'http://127.0.0.1:3100/api/health',
      'http://169.254.169.254/latest/meta-data/',
      'http://10.0.0.1/',
      'http://localhost/',
    ]) {
      const res = await agent.get('/api/link-preview').query({ url: badUrl });
      expect(res.status).toBe(400);
    }
  });

  it('supports admin invite rotation, password reset, and user kick', async () => {
    const { db, app } = setupTestServer();
    dbsToClose.push(db);

    const { agent: admin, res: adminReg } = await registerUser(app, 'admin1');
    const { agent: member, res: memberReg } = await registerUser(app, 'member1');
    const memberId = memberReg.body.user.id;

    // Non-admin blocked from admin endpoints
    expect((await member.get('/api/admin/invite')).status).toBe(403);

    // Get initial invite
    const inv1 = await admin.get('/api/admin/invite');
    expect(inv1.status).toBe(200);
    expect(inv1.body.inviteCode).toBe('secret-invite-42');

    // Rotate invite
    const rot = await admin.post('/api/admin/invite/rotate');
    expect(rot.status).toBe(200);
    expect(rot.body.inviteCode).toMatch(/^yoursetup-[0-9a-f]{6}$/);

    // Old invite rejected on /register, new invite accepted
    const oldReg = await registerUser(app, 'latecomer', 'password123', 'secret-invite-42');
    expect(oldReg.res.status).toBe(403);
    const newReg = await registerUser(app, 'newcomer', 'password123', rot.body.inviteCode);
    expect(newReg.res.status).toBe(201);

    // Reset member password
    const resetRes = await admin
      .post(`/api/admin/users/${memberId}/reset-password`)
      .send({ newPassword: 'newpassword99' });
    expect(resetRes.status).toBe(200);

    const loginNew = await request(app)
      .post('/api/auth/login')
      .send({ username: 'member1', password: 'newpassword99' });
    expect(loginNew.status).toBe(200);

    // Admin cannot delete self
    const selfDel = await admin.delete(`/api/admin/users/${adminReg.body.user.id}`);
    expect(selfDel.status).toBe(400);

    // Admin can delete member
    const kickRes = await admin.delete(`/api/admin/users/${memberId}`);
    expect(kickRes.status).toBe(200);
    expect(kickRes.body.ok).toBe(true);
  });

  it('broadcasts typing:update to other sockets only', async () => {
    const { db, app, attach } = setupTestServer();
    dbsToClose.push(db);

    const server = http.createServer(app);
    attach(server);
    serversToClose.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const { res: aReg } = await registerUser(baseUrl, 'alice');
    const { res: bReg } = await registerUser(baseUrl, 'bob');
    const aCookie = (aReg.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    const bCookie = (bReg.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

    const aSock = createClient(baseUrl, { extraHeaders: { Cookie: aCookie }, transports: ['websocket'] });
    const bSock = createClient(baseUrl, { extraHeaders: { Cookie: bCookie }, transports: ['websocket'] });
    socketsToClose.push(aSock, bSock);
    await Promise.all([
      new Promise<void>((r) => aSock.on('connect', r)),
      new Promise<void>((r) => bSock.on('connect', r)),
    ]);

    let aGotOwnTyping = false;
    aSock.on('typing:update', () => {
      aGotOwnTyping = true;
    });

    const bTypingPromise = new Promise<{ channelId: number; username: string; displayName: string }>((resolve) => {
      bSock.once('typing:update', resolve);
    });

    aSock.emit('typing:start', { channelId: 1 });
    const typingPayload = await bTypingPromise;
    await new Promise((r) => setTimeout(r, 50));

    expect(typingPayload.channelId).toBe(1);
    expect(typingPayload.username).toBe('alice');
    expect(typingPayload.displayName).toBe('alice');
    expect(aGotOwnTyping).toBe(false);
  });

  it('migrates soundboard table to add source_url column safely', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hz-sb-mig-'));
    tempDirsToClean.push(tmpDir);
    const dbFile = path.join(tmpDir, 'v2-old.db');

    const old = new DatabaseSync(dbFile);
    old.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        avatar_color TEXT NOT NULL,
        is_admin INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        display_name TEXT,
        status TEXT NOT NULL DEFAULT 'online',
        custom_status TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE channels (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('text', 'voice')),
        position INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        reply_to_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
        edited_at TEXT,
        pinned INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE soundboard (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        uploaded_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    old.close();

    const migrated = createDb(dbFile, 'inv');
    dbsToClose.push(migrated);

    const cols = migrated
      .prepare('PRAGMA table_info(soundboard)')
      .all() as unknown as Array<{ name: string }>;
    expect(cols.some((c) => c.name === 'source_url')).toBe(true);
  });

  it('strictly validates MyInstants URLs and parses search HTML', () => {
    // Valid audio URLs
    expect(parseMyInstantsAudioUrl('https://myinstants.com/media/sounds/bruh.mp3')).toBe(
      'https://www.myinstants.com/media/sounds/bruh.mp3'
    );
    expect(
      parseMyInstantsAudioUrl('https://www.myinstants.com/media/sounds/vine-boom_1.mp3')
    ).toBe('https://www.myinstants.com/media/sounds/vine-boom_1.mp3');

    // Rejected audio URLs (SSRF, traversal, query, wrong host/ext/scheme)
    expect(parseMyInstantsAudioUrl('http://www.myinstants.com/media/sounds/bruh.mp3')).toBeNull();
    expect(parseMyInstantsAudioUrl('https://evil.com/media/sounds/bruh.mp3')).toBeNull();
    expect(parseMyInstantsAudioUrl('https://www.myinstants.com/media/sounds/../secret.mp3')).toBeNull();
    expect(parseMyInstantsAudioUrl('https://www.myinstants.com/media/sounds/bruh.mp3?x=1')).toBeNull();
    expect(parseMyInstantsAudioUrl('https://www.myinstants.com/media/sounds/bruh.wav')).toBeNull();

    // Valid page URLs
    expect(parseMyInstantsPageUrl('https://myinstants.com/en/instant/bruh-sound-123/')).toBe(
      'https://www.myinstants.com/en/instant/bruh-sound-123/'
    );
    expect(parseMyInstantsPageUrl('https://www.myinstants.com/tr/instant/vine-boom')).toBe(
      'https://www.myinstants.com/tr/instant/vine-boom/'
    );

    // Rejected page URLs
    expect(parseMyInstantsPageUrl('https://evil.com/en/instant/bruh/')).toBeNull();
    expect(parseMyInstantsPageUrl('https://www.myinstants.com/english/instant/bruh/')).toBeNull();
    expect(parseMyInstantsPageUrl('https://www.myinstants.com/en/instant/bruh/?a=1')).toBeNull();

    // HTML extraction: entities, dedupe, max 20
    const sampleHtml = `
      <div class="instant">
        <button onclick="play('/media/sounds/bruh.mp3', 'l1', 'bruh')" title="Play Bruh sound"></button>
        <a href="/en/instant/bruh/" class="instant-link link-secondary">Bruh &amp; Co</a>
      </div>
      <div class="instant">
        <button onclick="play('/media/sounds/bruh.mp3', 'l2', 'bruh')"></button>
        <a href="/en/instant/bruh/" class="instant-link">Duplicate</a>
      </div>
      <div class="instant">
        <button onclick="play('/media/sounds/vine-boom.mp3', 'l3', 'vb')"></button>
        <a href="/en/instant/vine-boom/" class="instant-link">Vine &#39;Boom&#39;</a>
      </div>
    `;
    const results = extractMyInstantsResults(sampleHtml);
    expect(results).toEqual([
      { name: 'Bruh & Co', audioUrl: 'https://www.myinstants.com/media/sounds/bruh.mp3' },
      { name: "Vine 'Boom'", audioUrl: 'https://www.myinstants.com/media/sounds/vine-boom.mp3' },
    ]);
  });

  it('adds zero-disk MyInstants links via POST /api/soundboard/link, enforces 40 cap, and validates preview/search', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hz-mi-'));
    tempDirsToClean.push(tmpDir);
    const dbFile = path.join(tmpDir, 'test.db');

    const { db, app } = setupTestServer({ dbPath: dbFile });
    dbsToClose.push(db);
    const { agent } = await registerUser(app, 'admin1');

    // Invalid search query -> 400
    expect((await agent.get('/api/soundboard/myinstants/search?q=')).status).toBe(400);
    expect(
      (await agent.get('/api/soundboard/myinstants/search').query({ q: 'a'.repeat(61) })).status
    ).toBe(400);

    // Invalid preview URL -> 400
    expect(
      (await agent.get('/api/soundboard/myinstants/preview').query({ url: 'http://127.0.0.1/a.mp3' }))
        .status
    ).toBe(400);

    // Invalid link URL -> 400
    expect(
      (await agent.post('/api/soundboard/link').send({ url: 'https://evil.com/x.mp3', name: 'bad' }))
        .status
    ).toBe(400);

    // Add valid direct MyInstants audio link -> 201, zero disk files
    const added = await agent.post('/api/soundboard/link').send({
      url: 'https://myinstants.com/media/sounds/bruh.mp3',
      name: 'Bruh',
    });
    expect(added.status).toBe(201);
    expect(added.body.sound.name).toBe('Bruh');
    expect(added.body.sound.sizeBytes).toBe(0);
    expect(added.body.sound.sourceUrl).toBe('https://www.myinstants.com/media/sounds/bruh.mp3');

    const soundsDir = path.join(tmpDir, 'sounds');
    const filesOnDisk = fs.existsSync(soundsDir) ? fs.readdirSync(soundsDir) : [];
    expect(filesOnDisk).toHaveLength(0);

    // Add 39 more links -> total 40 -> 41st rejected with 400
    for (let i = 0; i < 39; i++) {
      const r = await agent.post('/api/soundboard/link').send({
        url: `https://www.myinstants.com/media/sounds/sfx_${i}.mp3`,
        name: `MI ${i}`,
      });
      expect(r.status).toBe(201);
    }
    const overflow = await agent.post('/api/soundboard/link').send({
      url: 'https://www.myinstants.com/media/sounds/sfx_overflow.mp3',
      name: 'Overflow',
    });
    expect(overflow.status).toBe(400);

    // Delete link-based sound cleanly
    const del = await agent.delete(`/api/soundboard/${added.body.sound.id}`);
    expect(del.status).toBe(200);
    expect(del.body.ok).toBe(true);
  });

  it('supports channel polls CRUD, vote upserting, and author/admin delete guard', async () => {
    const { db, app } = setupTestServer();
    dbsToClose.push(db);

    const { agent: admin } = await registerUser(app, 'admin1');
    const { agent: member, res: memberReg } = await registerUser(app, 'member1');
    const { agent: other } = await registerUser(app, 'other1');

    const channelsRes = await admin.get('/api/channels');
    const textChannel = channelsRes.body.channels.find((c: { type: string }) => c.type === 'text');

    // Reject < 2 options
    const badPoll = await member
      .post(`/api/channels/${textChannel.id}/polls`)
      .send({ question: 'Oyun?', options: ['Tek'] });
    expect(badPoll.status).toBe(400);

    // Create poll
    const created = await member
      .post(`/api/channels/${textChannel.id}/polls`)
      .send({ question: 'Bu akşam ne oynayalım?', options: ['CS2', 'Valorant', 'UNO'] });
    expect(created.status).toBe(201);
    expect(created.body.poll.question).toBe('Bu akşam ne oynayalım?');
    expect(created.body.poll.options).toEqual(['CS2', 'Valorant', 'UNO']);
    const pollId = created.body.poll.id;

    // Vote and switch vote (upsert)
    const vote1 = await member.post(`/api/polls/${pollId}/vote`).send({ optionIndex: 0 });
    expect(vote1.status).toBe(200);
    expect(vote1.body.poll.votes[0]).toEqual([memberReg.body.user.id]);

    const vote2 = await member.post(`/api/polls/${pollId}/vote`).send({ optionIndex: 2 });
    expect(vote2.status).toBe(200);
    expect(vote2.body.poll.votes[0]).toBeUndefined();
    expect(vote2.body.poll.votes[2]).toEqual([memberReg.body.user.id]);

    // List polls
    const listed = await admin.get(`/api/channels/${textChannel.id}/polls`);
    expect(listed.status).toBe(200);
    expect(listed.body.polls).toHaveLength(1);

    // Non-author non-admin cannot delete
    expect((await other.delete(`/api/polls/${pollId}`)).status).toBe(403);

    // Admin can delete
    const deleted = await admin.delete(`/api/polls/${pollId}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.ok).toBe(true);
  });

  it('extracts YouTube video IDs strictly and syncs Watch Together, Whiteboard, and UNO over Socket.IO', async () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=42')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://music.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://evil.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(extractYouTubeVideoId('https://youtu.be/short')).toBeNull();

    const { db, app, attach } = setupTestServer();
    dbsToClose.push(db);
    const server = http.createServer(app);
    attach(server);
    serversToClose.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const { res: aReg } = await registerUser(baseUrl, 'alice');
    const { res: bReg } = await registerUser(baseUrl, 'bob');
    const aCookie = (aReg.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    const bCookie = (bReg.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

    const aSock = createClient(baseUrl, { extraHeaders: { Cookie: aCookie }, transports: ['websocket'] });
    const bSock = createClient(baseUrl, { extraHeaders: { Cookie: bCookie }, transports: ['websocket'] });
    socketsToClose.push(aSock, bSock);
    await Promise.all([
      new Promise<void>((r) => aSock.on('connect', r)),
      new Promise<void>((r) => bSock.on('connect', r)),
    ]);

    // Watch Together sync
    const watchAdded = new Promise<{ queue: Array<{ videoId: string; id: string }>; currentItemId: string | null }>((resolve) => {
      bSock.once('watch:state', resolve);
    });
    aSock.emit('watch:add', { url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Test Video' });
    const wState = await watchAdded;
    expect(wState.queue).toHaveLength(1);
    expect(wState.queue[0].videoId).toBe('dQw4w9WgXcQ');
    expect(wState.currentItemId).toBe(wState.queue[0].id);

    // Whiteboard stroke & undo
    const wbStrokePromise = new Promise<{ id: string; color: string }>((resolve) => {
      bSock.once('wb:stroke', resolve);
    });
    aSock.emit('wb:stroke', { id: 's1', color: '#ff0000', size: 5, points: [[0.1, 0.1], [0.5, 0.5]] });
    const receivedStroke = await wbStrokePromise;
    expect(receivedStroke.id).toBe('s1');

    const wbUndoPromise = new Promise<unknown[]>((resolve) => {
      bSock.once('wb:state', resolve);
    });
    aSock.emit('wb:undo');
    const afterUndo = await wbUndoPromise;
    expect(afterUndo).toHaveLength(0);

    // UNO personalized hands via Socket.IO
    aSock.emit('uno:join');
    bSock.emit('uno:join');
    await new Promise((r) => setTimeout(r, 60));

    const aUnoState = new Promise<{ status: string; myHand: Array<{ id: string }> }>((resolve) => {
      aSock.once('uno:state', resolve);
    });
    const bUnoState = new Promise<{ status: string; myHand: Array<{ id: string }> }>((resolve) => {
      bSock.once('uno:state', resolve);
    });
    aSock.emit('uno:start');
    const [aUno, bUno] = await Promise.all([aUnoState, bUnoState]);
    expect(aUno.status).toBe('playing');
    expect(aUno.myHand).toHaveLength(7);
    expect(bUno.myHand).toHaveLength(7);
    expect(aUno.myHand[0].id).not.toBe(bUno.myHand[0].id);
  });
});
