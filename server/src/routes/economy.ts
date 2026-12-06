import { Router } from 'express';
import type { AppConfig } from '../config.js';
import type { AppDb } from '../db.js';
import { createRequireAuth, type AuthedRequest } from '../auth.js';
import { CAFE_MENU, getLeaderboard, getUserLedger } from '../economy.js';

export function createEconomyRouter(db: AppDb, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db, config);

  router.use(requireAuth);

  router.get('/menu', (_req, res) => {
    res.json({ menu: CAFE_MENU });
  });

  router.get('/leaderboard', (_req, res) => {
    res.json(getLeaderboard(db));
  });

  router.get('/me', (req: AuthedRequest, res) => {
    res.json(getUserLedger(db, req.user!.id));
  });

  return router;
}
