import crypto from 'node:crypto';
import { Router } from 'express';
import type { AppConfig } from '../config.js';
import {
  AVATAR_COLORS,
  getInviteCode,
  getUserById,
  toPublicUser,
  USER_SELECT_COLS,
  VALID_USER_STATUSES,
  type AppDb,
  type UserRow,
  type UserStatus,
} from '../db.js';
import {
  clearSessionCookie,
  createAuthRateLimiter,
  createRequireAuth,
  hashPassword,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  type AuthedRequest,
} from '../auth.js';

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function createAuthRouter(
  db: AppDb,
  config: AppConfig,
  options?: { rateLimitMax?: number; onUsersChanged?: () => void }
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db, config);
  const limiter = createAuthRateLimiter(options?.rateLimitMax ?? 15, 60_000);

  router.post('/register', limiter, (req, res) => {
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const inviteCode = typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim() : '';

    const activeInviteCode = getInviteCode(db, config.inviteCode);
    if (!timingSafeEqualString(inviteCode, activeInviteCode)) {
      res.status(403).json({ error: 'Invalid invite code.' });
      return;
    }

    if (rawUsername.length < 2 || rawUsername.length > 24 || !/^[a-zA-Z0-9_.-]+$/.test(rawUsername)) {
      res.status(400).json({
        error: 'Username must be 2–24 characters and contain only letters, numbers, _, ., or -.',
      });
      return;
    }

    if (password.length < 4 || password.length > 100) {
      res.status(400).json({ error: 'Password must be at least 4 characters.' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get(rawUsername);
    if (existing) {
      res.status(409).json({ error: 'This username is already taken.' });
      return;
    }

    const userCount = (
      db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }
    ).c;
    const isAdmin = userCount === 0 ? 1 : 0;
    const avatarColor = AVATAR_COLORS[userCount % AVATAR_COLORS.length];
    const passwordHash = hashPassword(password);

    const info = db
      .prepare(
        'INSERT INTO users (username, password_hash, avatar_color, is_admin) VALUES (?, ?, ?, ?)'
      )
      .run(rawUsername, passwordHash, avatarColor, isAdmin);

    const row = db
      .prepare(`SELECT ${USER_SELECT_COLS} FROM users WHERE id = ?`)
      .get(Number(info.lastInsertRowid)) as unknown as UserRow;

    const user = toPublicUser(row);
    const token = signSessionToken(user, config.jwtSecret);
    setSessionCookie(res, token, config);
    options?.onUsersChanged?.();
    res.status(201).json({ user });
  });

  router.post('/login', limiter, (req, res) => {
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!rawUsername || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const row = db
      .prepare(`SELECT ${USER_SELECT_COLS} FROM users WHERE username = ?`)
      .get(rawUsername) as UserRow | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const user = toPublicUser(row);
    const token = signSessionToken(user, config.jwtSecret);
    setSessionCookie(res, token, config);
    res.json({ user });
  });

  router.post('/logout', (_req, res) => {
    clearSessionCookie(res, config);
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.user });
  });

  router.patch('/profile', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const updates: string[] = [];
    const params: Array<string | null | number> = [];

    if (req.body?.displayName !== undefined) {
      if (typeof req.body.displayName !== 'string') {
        res.status(400).json({ error: 'Invalid display name.' });
        return;
      }
      const trimmed = req.body.displayName.trim();
      if (trimmed.length > 32) {
        res.status(400).json({ error: 'Display name can be at most 32 characters.' });
        return;
      }
      updates.push('display_name = ?');
      params.push(trimmed.length > 0 ? trimmed : null);
    }

    if (req.body?.avatarColor !== undefined) {
      if (typeof req.body.avatarColor !== 'string' || !HEX_COLOR_RE.test(req.body.avatarColor)) {
        res.status(400).json({ error: 'Invalid avatar color (must be #RRGGBB).' });
        return;
      }
      updates.push('avatar_color = ?');
      params.push(req.body.avatarColor);
    }

    if (req.body?.status !== undefined) {
      if (
        typeof req.body.status !== 'string' ||
        !VALID_USER_STATUSES.includes(req.body.status as UserStatus)
      ) {
        res.status(400).json({ error: 'Invalid status (must be online, idle, or dnd).' });
        return;
      }
      updates.push('status = ?');
      params.push(req.body.status);
    }

    if (req.body?.customStatus !== undefined) {
      if (typeof req.body.customStatus !== 'string') {
        res.status(400).json({ error: 'Invalid custom status.' });
        return;
      }
      const trimmed = req.body.customStatus.trim();
      if (trimmed.length > 80) {
        res.status(400).json({ error: 'Custom status can be at most 80 characters.' });
        return;
      }
      updates.push('custom_status = ?');
      params.push(trimmed);
    }

    if (updates.length > 0) {
      params.push(userId);
      db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
      options?.onUsersChanged?.();
    }

    const updatedUser = getUserById(db, userId);
    res.json({ user: updatedUser });
  });

  return router;
}
