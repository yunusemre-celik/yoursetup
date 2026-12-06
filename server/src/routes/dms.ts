import { Router } from 'express';
import type { AppConfig } from '../config.js';
import { getDmHistory, type AppDb } from '../db.js';
import { createRequireAuth, type AuthedRequest } from '../auth.js';

export function createDmsRouter(db: AppDb, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db, config);

  router.use(requireAuth);

  router.get('/:userId', (req: AuthedRequest, res) => {
    const otherUserId = Number(req.params.userId);
    if (!Number.isInteger(otherUserId) || otherUserId <= 0) {
      res.status(400).json({ error: 'Geçersiz kullanıcı ID.' });
      return;
    }

    const otherUser = db
      .prepare('SELECT id FROM users WHERE id = ?')
      .get(otherUserId);
    if (!otherUser) {
      res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
      return;
    }

    const limit = Number(req.query.limit ?? 100);
    const messages = getDmHistory(
      db,
      req.user!.id,
      otherUserId,
      Number.isFinite(limit) ? limit : 100
    );
    res.json({ messages });
  });

  return router;
}
