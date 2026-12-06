import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { AppConfig } from './config.js';
import { toPublicUser, USER_SELECT_COLS, type AppDb, type PublicUser, type UserRow } from './db.js';

export const SESSION_COOKIE_NAME = 'hz_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface AuthTokenPayload {
  sub: number;
  username: string;
}

export interface AuthedRequest extends Request {
  user?: PublicUser;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function signSessionToken(
  user: PublicUser,
  jwtSecret: string
): string {
  return jwt.sign(
    { sub: user.id, username: user.username },
    jwtSecret,
    { expiresIn: SESSION_TTL_SECONDS }
  );
}

export function verifySessionToken(
  token: string,
  jwtSecret: string
): AuthTokenPayload | null {
  try {
    const decoded = jwt.verify(token, jwtSecret);
    if (
      typeof decoded === 'object' &&
      decoded !== null &&
      typeof decoded.sub === 'number' &&
      typeof (decoded as Record<string, unknown>).username === 'string'
    ) {
      return {
        sub: decoded.sub,
        username: (decoded as Record<string, unknown>).username as string,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function setSessionCookie(
  res: Response,
  token: string,
  config: AppConfig
): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    maxAge: SESSION_TTL_SECONDS * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response, config: AppConfig): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
  });
}

export function resolveUserFromCookie(
  token: string | undefined,
  db: AppDb,
  jwtSecret: string
): PublicUser | null {
  if (!token) return null;
  const payload = verifySessionToken(token, jwtSecret);
  if (!payload) return null;
  const row = db
    .prepare(`SELECT ${USER_SELECT_COLS} FROM users WHERE id = ?`)
    .get(payload.sub) as UserRow | undefined;
  if (!row) return null;
  return toPublicUser(row);
}

export function createRequireAuth(db: AppDb, config: AppConfig) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const user = resolveUserFromCookie(token, db, config.jwtSecret);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    req.user = user;
    next();
  };
}

export function createAuthRateLimiter(
  maxRequests = 15,
  windowMs = 60_000
) {
  const hits = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= maxRequests) {
      res.status(429).json({
        error: 'Too many attempts. Please wait a moment.',
      });
      return;
    }
    recent.push(now);
    hits.set(key, recent);
    next();
  };
}
