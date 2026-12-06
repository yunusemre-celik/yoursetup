import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

export type AppDb = DatabaseSyncType;

export type UserStatus = 'online' | 'idle' | 'dnd';

export interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  avatar_color: string;
  is_admin: number;
  created_at: string;
  display_name: string | null;
  status: string;
  custom_status: string;
  balance: number;
}

export interface PublicUser {
  id: number;
  username: string;
  displayName: string;
  avatarColor: string;
  isAdmin: boolean;
  status: UserStatus;
  customStatus: string;
  balance: number;
  createdAt: string;
}

export interface InviteRecord {
  id: number;
  label: string;
  createdBy: number;
  createdByUsername: string;
  expiresAt: string;
  usedBy: number | null;
  usedByUsername: string | null;
  usedAt: string | null;
  revoked: boolean;
  createdAt: string;
  status: 'active' | 'used' | 'revoked' | 'expired';
}

export interface LedgerTransaction {
  id: number;
  userId: number;
  username: string;
  displayName: string;
  amount: number;
  reason: string;
  description: string;
  createdAt: string;
}

export interface ChannelRow {
  id: number;
  name: string;
  type: 'text' | 'voice';
  position: number;
  created_at: string;
}

export interface Channel {
  id: number;
  name: string;
  type: 'text' | 'voice';
  position: number;
}

export interface MessageReply {
  id: number;
  username: string;
  displayName: string;
  content: string;
}

export interface MessageReaction {
  emoji: string;
  userIds: number[];
}

export interface Message {
  id: number;
  channelId: number;
  userId: number;
  username: string;
  displayName: string;
  avatarColor: string;
  content: string;
  createdAt: string;
  replyToId: number | null;
  replyTo: MessageReply | null;
  editedAt: string | null;
  pinned: boolean;
  reactions: MessageReaction[];
}

export interface DmMessage {
  id: number;
  senderId: number;
  receiverId: number;
  senderUsername: string;
  senderDisplayName: string;
  senderAvatarColor: string;
  content: string;
  createdAt: string;
}

export interface SoundItem {
  id: number;
  name: string;
  sizeBytes: number;
  uploadedBy: number;
  sourceUrl: string | null;
  createdAt: string;
}

export interface Poll {
  id: number;
  channelId: number;
  userId: number;
  username: string;
  question: string;
  options: string[];
  votes: Record<number, number[]>;
  createdAt: string;
}

export const AVATAR_COLORS = [
  '#5865F2',
  '#57F287',
  '#FEE75C',
  '#EB459E',
  '#ED4245',
  '#3BA55C',
  '#FAA61A',
  '#1ABC9C',
];

export const VALID_USER_STATUSES: readonly UserStatus[] = ['online', 'idle', 'dnd'];

function normalizeStatus(status: string | null | undefined): UserStatus {
  if (status === 'idle' || status === 'dnd') return status;
  return 'online';
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name && row.display_name.trim().length > 0 ? row.display_name : row.username,
    avatarColor: row.avatar_color,
    isAdmin: row.is_admin === 1,
    status: normalizeStatus(row.status),
    customStatus: row.custom_status ?? '',
    balance: typeof row.balance === 'number' ? row.balance : 500,
    createdAt: row.created_at,
  };
}

function getColumnNames(db: AppDb, tableName: string): Set<string> {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as unknown as Array<{ name: string }>;
  return new Set(cols.map((c) => c.name));
}

export function createDb(dbPath: string, defaultInviteCode?: string): AppDb {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      avatar_color TEXT NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      display_name TEXT,
      status TEXT NOT NULL DEFAULT 'online',
      custom_status TEXT NOT NULL DEFAULT '',
      balance INTEGER NOT NULL DEFAULT 500
    );

    CREATE TABLE IF NOT EXISTS channels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('text', 'voice')),
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      reply_to_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
      edited_at TEXT,
      pinned INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_messages_channel_id_id
      ON messages(channel_id, id DESC);
  `);

  // Backward-compatible migrations for existing live databases
  const userCols = getColumnNames(db, 'users');
  if (!userCols.has('display_name')) {
    db.exec('ALTER TABLE users ADD COLUMN display_name TEXT;');
  }
  if (!userCols.has('status')) {
    db.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'online';");
  }
  if (!userCols.has('custom_status')) {
    db.exec("ALTER TABLE users ADD COLUMN custom_status TEXT NOT NULL DEFAULT '';");
  }
  if (!userCols.has('balance')) {
    db.exec('ALTER TABLE users ADD COLUMN balance INTEGER NOT NULL DEFAULT 500;');
  }

  const msgCols = getColumnNames(db, 'messages');
  if (!msgCols.has('reply_to_id')) {
    db.exec('ALTER TABLE messages ADD COLUMN reply_to_id INTEGER REFERENCES messages(id) ON DELETE SET NULL;');
  }
  if (!msgCols.has('edited_at')) {
    db.exec('ALTER TABLE messages ADD COLUMN edited_at TEXT;');
  }
  if (!msgCols.has('pinned')) {
    db.exec('ALTER TABLE messages ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS reactions (
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      PRIMARY KEY (message_id, user_id, emoji)
    );

    CREATE TABLE IF NOT EXISTS dm_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_dm_messages_pair
      ON dm_messages(sender_id, receiver_id, id DESC);

    CREATE TABLE IF NOT EXISTS soundboard (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      uploaded_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS polls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      question TEXT NOT NULL,
      options_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_polls_channel_id
      ON polls(channel_id, id DESC);

    CREATE TABLE IF NOT EXISTS poll_votes (
      poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      option_index INTEGER NOT NULL,
      PRIMARY KEY (poll_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS invites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL DEFAULT '',
      created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      used_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      used_at TEXT,
      revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_invites_token_hash
      ON invites(token_hash);

    CREATE TABLE IF NOT EXISTS ledger_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount INTEGER NOT NULL,
      reason TEXT NOT NULL,
      description TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_ledger_user_id
      ON ledger_transactions(user_id, id DESC);
  `);

  const soundboardCols = getColumnNames(db, 'soundboard');
  if (!soundboardCols.has('source_url')) {
    db.exec('ALTER TABLE soundboard ADD COLUMN source_url TEXT;');
  }

  if (defaultInviteCode) {
    ensureInviteCodeSeeded(db, defaultInviteCode);
  }

  const count = (
    db.prepare('SELECT COUNT(*) as c FROM channels').get() as { c: number }
  ).c;

  if (count === 0) {
    const insert = db.prepare(
      'INSERT INTO channels (name, type, position) VALUES (?, ?, ?)'
    );
    db.exec('BEGIN');
    try {
      insert.run('genel', 'text', 0);
      insert.run('oyun', 'text', 1);
      insert.run('linkler', 'text', 2);
      insert.run('Sohbet 1', 'voice', 0);
      insert.run('Sohbet 2', 'voice', 1);
      insert.run('AFK', 'voice', 2);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  return db;
}

export function ensureInviteCodeSeeded(db: AppDb, fallbackInviteCode: string): void {
  db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('invite_code', ?)").run(
    fallbackInviteCode
  );
}

export function getInviteCode(db: AppDb, fallbackInviteCode: string): string {
  ensureInviteCodeSeeded(db, fallbackInviteCode);
  const row = db
    .prepare("SELECT value FROM settings WHERE key = 'invite_code'")
    .get() as { value: string } | undefined;
  return row?.value ?? fallbackInviteCode;
}

export function setInviteCode(db: AppDb, inviteCode: string): void {
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('invite_code', ?)").run(
    inviteCode
  );
}

export function getAllChannels(db: AppDb): Channel[] {
  const rows = db
    .prepare(
      'SELECT id, name, type, position FROM channels ORDER BY type ASC, position ASC, id ASC'
    )
    .all() as unknown as ChannelRow[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    type: r.type,
    position: r.position,
  }));
}

export const USER_SELECT_COLS =
  'id, username, password_hash, avatar_color, is_admin, created_at, display_name, status, custom_status, balance';

export function getUserById(db: AppDb, userId: number): PublicUser | null {
  const row = db
    .prepare(`SELECT ${USER_SELECT_COLS} FROM users WHERE id = ?`)
    .get(userId) as UserRow | undefined;
  return row ? toPublicUser(row) : null;
}

export function getAllPublicUsers(db: AppDb): PublicUser[] {
  const rows = db
    .prepare(
      `SELECT ${USER_SELECT_COLS} FROM users ORDER BY username COLLATE NOCASE ASC`
    )
    .all() as unknown as UserRow[];
  return rows.map(toPublicUser);
}

export function getMessageReactions(db: AppDb, messageId: number): MessageReaction[] {
  const rows = db
    .prepare('SELECT emoji, user_id FROM reactions WHERE message_id = ? ORDER BY rowid ASC')
    .all(messageId) as unknown as Array<{ emoji: string; user_id: number }>;

  const map = new Map<string, number[]>();
  for (const r of rows) {
    let list = map.get(r.emoji);
    if (!list) {
      list = [];
      map.set(r.emoji, list);
    }
    list.push(r.user_id);
  }

  return Array.from(map.entries()).map(([emoji, userIds]) => ({ emoji, userIds }));
}

function getReactionsForMessageIds(
  db: AppDb,
  messageIds: number[]
): Map<number, MessageReaction[]> {
  const result = new Map<number, MessageReaction[]>();
  if (messageIds.length === 0) return result;

  const placeholders = messageIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT message_id, emoji, user_id FROM reactions WHERE message_id IN (${placeholders}) ORDER BY rowid ASC`
    )
    .all(...messageIds) as unknown as Array<{
    message_id: number;
    emoji: string;
    user_id: number;
  }>;

  const grouped = new Map<number, Map<string, number[]>>();
  for (const r of rows) {
    let byEmoji = grouped.get(r.message_id);
    if (!byEmoji) {
      byEmoji = new Map();
      grouped.set(r.message_id, byEmoji);
    }
    let userIds = byEmoji.get(r.emoji);
    if (!userIds) {
      userIds = [];
      byEmoji.set(r.emoji, userIds);
    }
    userIds.push(r.user_id);
  }

  for (const [msgId, byEmoji] of grouped.entries()) {
    result.set(
      msgId,
      Array.from(byEmoji.entries()).map(([emoji, userIds]) => ({ emoji, userIds }))
    );
  }
  return result;
}

interface EnrichedMessageRow {
  id: number;
  channel_id: number;
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_color: string;
  content: string;
  created_at: string;
  reply_to_id: number | null;
  edited_at: string | null;
  pinned: number;
  reply_username: string | null;
  reply_display_name: string | null;
  reply_content: string | null;
}

const ENRICHED_MESSAGE_SELECT = `
  SELECT
    m.id,
    m.channel_id,
    m.user_id,
    u.username,
    u.display_name,
    u.avatar_color,
    m.content,
    m.created_at,
    m.reply_to_id,
    m.edited_at,
    m.pinned,
    ru.username AS reply_username,
    ru.display_name AS reply_display_name,
    rm.content AS reply_content
  FROM messages m
  JOIN users u ON u.id = m.user_id
  LEFT JOIN messages rm ON rm.id = m.reply_to_id
  LEFT JOIN users ru ON ru.id = rm.user_id
`;

function mapEnrichedMessageRow(
  r: EnrichedMessageRow,
  reactions: MessageReaction[]
): Message {
  const displayName =
    r.display_name && r.display_name.trim().length > 0 ? r.display_name : r.username;
  const replyTo: MessageReply | null =
    r.reply_to_id !== null && r.reply_username !== null && r.reply_content !== null
      ? {
          id: r.reply_to_id,
          username: r.reply_username,
          displayName:
            r.reply_display_name && r.reply_display_name.trim().length > 0
              ? r.reply_display_name
              : r.reply_username,
          content: r.reply_content,
        }
      : null;

  return {
    id: r.id,
    channelId: r.channel_id,
    userId: r.user_id,
    username: r.username,
    displayName,
    avatarColor: r.avatar_color,
    content: r.content,
    createdAt: r.created_at,
    replyToId: r.reply_to_id,
    replyTo,
    editedAt: r.edited_at,
    pinned: r.pinned === 1,
    reactions,
  };
}

export function getMessageById(db: AppDb, messageId: number): Message | null {
  const row = db
    .prepare(`${ENRICHED_MESSAGE_SELECT} WHERE m.id = ?`)
    .get(messageId) as EnrichedMessageRow | undefined;
  if (!row) return null;
  const reactions = getMessageReactions(db, row.id);
  return mapEnrichedMessageRow(row, reactions);
}

export interface GetChannelMessagesOptions {
  limit?: number;
  q?: string;
  pinned?: boolean;
}

export function getChannelMessages(
  db: AppDb,
  channelId: number,
  optionsOrLimit: number | GetChannelMessagesOptions = 100
): Message[] {
  const opts: GetChannelMessagesOptions =
    typeof optionsOrLimit === 'number' ? { limit: optionsOrLimit } : optionsOrLimit;
  const safeLimit = Math.min(Math.max(opts.limit ?? 100, 1), 200);

  const conditions: string[] = ['m.channel_id = ?'];
  const params: Array<number | string> = [channelId];

  if (opts.pinned) {
    conditions.push('m.pinned = 1');
  }

  if (opts.q && opts.q.trim().length > 0) {
    const escaped = opts.q.trim().replace(/[\\%_]/g, '\\$&');
    conditions.push("m.content LIKE ? ESCAPE '\\'");
    params.push(`%${escaped}%`);
  }

  params.push(safeLimit);

  const rows = db
    .prepare(
      `${ENRICHED_MESSAGE_SELECT}
       WHERE ${conditions.join(' AND ')}
       ORDER BY m.id DESC
       LIMIT ?`
    )
    .all(...params) as unknown as EnrichedMessageRow[];

  const ordered = rows.reverse();
  const reactionsMap = getReactionsForMessageIds(
    db,
    ordered.map((r) => r.id)
  );

  return ordered.map((r) => mapEnrichedMessageRow(r, reactionsMap.get(r.id) ?? []));
}

export function getDmHistory(
  db: AppDb,
  userAId: number,
  userBId: number,
  limit = 100
): DmMessage[] {
  const safeLimit = Math.min(Math.max(limit, 1), 200);
  const rows = db
    .prepare(
      `SELECT
         d.id,
         d.sender_id,
         d.receiver_id,
         u.username AS sender_username,
         u.display_name AS sender_display_name,
         u.avatar_color AS sender_avatar_color,
         d.content,
         d.created_at
       FROM dm_messages d
       JOIN users u ON u.id = d.sender_id
       WHERE (d.sender_id = ? AND d.receiver_id = ?)
          OR (d.sender_id = ? AND d.receiver_id = ?)
       ORDER BY d.id DESC
       LIMIT ?`
    )
    .all(userAId, userBId, userBId, userAId, safeLimit) as unknown as Array<{
    id: number;
    sender_id: number;
    receiver_id: number;
    sender_username: string;
    sender_display_name: string | null;
    sender_avatar_color: string;
    content: string;
    created_at: string;
  }>;

  return rows.reverse().map((r) => ({
    id: r.id,
    senderId: r.sender_id,
    receiverId: r.receiver_id,
    senderUsername: r.sender_username,
    senderDisplayName:
      r.sender_display_name && r.sender_display_name.trim().length > 0
        ? r.sender_display_name
        : r.sender_username,
    senderAvatarColor: r.sender_avatar_color,
    content: r.content,
    createdAt: r.created_at,
  }));
}

export function getAllSounds(db: AppDb): SoundItem[] {
  const rows = db
    .prepare(
      'SELECT id, name, size_bytes, uploaded_by, source_url, created_at FROM soundboard ORDER BY id ASC'
    )
    .all() as unknown as Array<{
    id: number;
    name: string;
    size_bytes: number;
    uploaded_by: number;
    source_url: string | null;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    sizeBytes: r.size_bytes,
    uploadedBy: r.uploaded_by,
    sourceUrl: r.source_url ?? null,
    createdAt: r.created_at,
  }));
}

interface PollRow {
  id: number;
  channel_id: number;
  user_id: number;
  username: string;
  question: string;
  options_json: string;
  created_at: string;
}

function hydratePoll(db: AppDb, row: PollRow): Poll {
  let options: string[] = [];
  try {
    const parsed = JSON.parse(row.options_json);
    if (Array.isArray(parsed)) {
      options = parsed.map((o) => String(o));
    }
  } catch {
    options = [];
  }

  const voteRows = db
    .prepare('SELECT user_id, option_index FROM poll_votes WHERE poll_id = ? ORDER BY rowid ASC')
    .all(row.id) as unknown as Array<{ user_id: number; option_index: number }>;

  const votes: Record<number, number[]> = {};
  for (const v of voteRows) {
    if (!votes[v.option_index]) {
      votes[v.option_index] = [];
    }
    votes[v.option_index].push(v.user_id);
  }

  return {
    id: row.id,
    channelId: row.channel_id,
    userId: row.user_id,
    username: row.username,
    question: row.question,
    options,
    votes,
    createdAt: row.created_at,
  };
}

export function getPollById(db: AppDb, pollId: number): Poll | null {
  const row = db
    .prepare(
      `SELECT p.id, p.channel_id, p.user_id, u.username, p.question, p.options_json, p.created_at
       FROM polls p
       JOIN users u ON u.id = p.user_id
       WHERE p.id = ?`
    )
    .get(pollId) as PollRow | undefined;
  return row ? hydratePoll(db, row) : null;
}

export function getChannelPolls(db: AppDb, channelId: number): Poll[] {
  const rows = db
    .prepare(
      `SELECT p.id, p.channel_id, p.user_id, u.username, p.question, p.options_json, p.created_at
       FROM polls p
       JOIN users u ON u.id = p.user_id
       WHERE p.channel_id = ?
       ORDER BY p.id DESC
       LIMIT 20`
    )
    .all(channelId) as unknown as PollRow[];
  return rows.map((r) => hydratePoll(db, r));
}

export function hashInviteToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSingleUseInvite(
  db: AppDb,
  createdBy: number,
  label = '',
  expiresInHours = 24
): { id: number; token: string; expiresAt: string } {
  const token = crypto.randomBytes(24).toString('base64url');
  const tokenHash = hashInviteToken(token);
  const clampedHours = Math.max(1, Math.min(168, Math.floor(expiresInHours)));
  const expiresAt = new Date(Date.now() + clampedHours * 3600_000).toISOString();
  const cleanLabel = label.trim().slice(0, 48);

  const info = db
    .prepare(
      'INSERT INTO invites (token_hash, label, created_by, expires_at) VALUES (?, ?, ?, ?)'
    )
    .run(tokenHash, cleanLabel, createdBy, expiresAt);

  return {
    id: Number(info.lastInsertRowid),
    token,
    expiresAt,
  };
}

export function findValidInviteByToken(
  db: AppDb,
  token: string
): { id: number; label: string; expiresAt: string } | null {
  const trimmed = token.trim();
  if (!trimmed || trimmed.length > 128) return null;
  const tokenHash = hashInviteToken(trimmed);
  const row = db
    .prepare(
      `SELECT id, label, expires_at, used_by, revoked
       FROM invites
       WHERE token_hash = ?`
    )
    .get(tokenHash) as
    | {
        id: number;
        label: string;
        expires_at: string;
        used_by: number | null;
        revoked: number;
      }
    | undefined;

  if (!row) return null;
  if (row.revoked === 1 || row.used_by !== null) return null;
  if (Date.parse(row.expires_at) <= Date.now()) return null;

  return {
    id: row.id,
    label: row.label,
    expiresAt: row.expires_at,
  };
}

export function consumeInviteToken(
  db: AppDb,
  inviteId: number,
  usedByUserId: number
): boolean {
  const info = db
    .prepare(
      `UPDATE invites
       SET used_by = ?, used_at = datetime('now')
       WHERE id = ? AND used_by IS NULL AND revoked = 0`
    )
    .run(usedByUserId, inviteId);
  return info.changes > 0;
}

export function revokeInvite(db: AppDb, inviteId: number): boolean {
  const info = db
    .prepare(
      'UPDATE invites SET revoked = 1 WHERE id = ? AND used_by IS NULL AND revoked = 0'
    )
    .run(inviteId);
  return info.changes > 0;
}

export function listInvites(db: AppDb): InviteRecord[] {
  const rows = db
    .prepare(
      `SELECT i.id, i.label, i.created_by, c.username as created_by_username,
              i.expires_at, i.used_by, u.username as used_by_username,
              i.used_at, i.revoked, i.created_at
       FROM invites i
       JOIN users c ON c.id = i.created_by
       LEFT JOIN users u ON u.id = i.used_by
       ORDER BY i.id DESC
       LIMIT 50`
    )
    .all() as unknown as Array<{
    id: number;
    label: string;
    created_by: number;
    created_by_username: string;
    expires_at: string;
    used_by: number | null;
    used_by_username: string | null;
    used_at: string | null;
    revoked: number;
    created_at: string;
  }>;

  const now = Date.now();
  return rows.map((r) => {
    let status: InviteRecord['status'] = 'active';
    if (r.used_by !== null) status = 'used';
    else if (r.revoked === 1) status = 'revoked';
    else if (Date.parse(r.expires_at) <= now) status = 'expired';
    return {
      id: r.id,
      label: r.label,
      createdBy: r.created_by,
      createdByUsername: r.created_by_username,
      expiresAt: r.expires_at,
      usedBy: r.used_by,
      usedByUsername: r.used_by_username,
      usedAt: r.used_at,
      revoked: r.revoked === 1,
      createdAt: r.created_at,
      status,
    };
  });
}
