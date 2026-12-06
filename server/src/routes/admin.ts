import crypto from 'node:crypto';
import { Router } from 'express';
import type { AppConfig } from '../config.js';
import { getInviteCode, setInviteCode, type AppDb } from '../db.js';
import { createRequireAuth, hashPassword, type AuthedRequest } from '../auth.js';

export function createAdminRouter(
  db: AppDb,
  config: AppConfig,
  options?: { onUsersChanged?: () => void }
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db, config);

  router.use(requireAuth);
  router.use((req: AuthedRequest, res, next) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: 'Admin yetkisi gerekli.' });
      return;
    }
    next();
  });

  router.get('/invite', (_req, res) => {
    const inviteCode = getInviteCode(db, config.inviteCode);
    res.json({ inviteCode });
  });

  router.post('/invite/rotate', (_req, res) => {
    const prefix =
      config.appName.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'yoursetup';
    const nextCode = `${prefix}-${crypto.randomBytes(3).toString('hex')}`;
    setInviteCode(db, nextCode);
    res.json({ inviteCode: nextCode });
  });

  router.post('/users/:id/reset-password', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Geçersiz kullanıcı ID.' });
      return;
    }

    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length < 4 || newPassword.length > 100) {
      res.status(400).json({ error: 'Yeni şifre en az 4 karakter olmalıdır.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
      return;
    }

    const passwordHash = hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, id);
    res.json({ ok: true });
  });

  router.delete('/users/:id', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Geçersiz kullanıcı ID.' });
      return;
    }

    if (id === req.user!.id) {
      res.status(400).json({ error: 'Kendinizi silemezsiniz.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
      return;
    }

    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    options?.onUsersChanged?.();
    res.json({ ok: true });
  });

  return router;
}
