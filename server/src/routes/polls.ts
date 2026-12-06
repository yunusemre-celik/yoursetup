import { Router } from 'express';
import type { AppConfig } from '../config.js';
import { getPollById, type AppDb } from '../db.js';
import { createRequireAuth, type AuthedRequest } from '../auth.js';

export interface PollsRouterOptions {
  onPollsChanged?: (channelId: number) => void;
}

export function createPollsRouter(
  db: AppDb,
  config: AppConfig,
  options?: PollsRouterOptions
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db, config);

  router.use(requireAuth);

  router.post('/:id/vote', (req: AuthedRequest, res) => {
    const pollId = Number(req.params.id);
    if (!Number.isInteger(pollId) || pollId <= 0) {
      res.status(400).json({ error: 'Invalid poll ID.' });
      return;
    }

    const poll = getPollById(db, pollId);
    if (!poll) {
      res.status(404).json({ error: 'Poll not found.' });
      return;
    }

    const optionIndex = Number(req.body?.optionIndex);
    if (
      !Number.isInteger(optionIndex) ||
      optionIndex < 0 ||
      optionIndex >= poll.options.length
    ) {
      res.status(400).json({ error: 'Invalid option.' });
      return;
    }

    db.prepare(
      'INSERT OR REPLACE INTO poll_votes (poll_id, user_id, option_index) VALUES (?, ?, ?)'
    ).run(pollId, req.user!.id, optionIndex);

    const updated = getPollById(db, pollId);
    options?.onPollsChanged?.(poll.channelId);
    res.json({ poll: updated });
  });

  router.delete('/:id', (req: AuthedRequest, res) => {
    const pollId = Number(req.params.id);
    if (!Number.isInteger(pollId) || pollId <= 0) {
      res.status(400).json({ error: 'Invalid poll ID.' });
      return;
    }

    const existing = db
      .prepare('SELECT id, channel_id, user_id FROM polls WHERE id = ?')
      .get(pollId) as { id: number; channel_id: number; user_id: number } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Poll not found.' });
      return;
    }

    if (existing.user_id !== req.user!.id && !req.user!.isAdmin) {
      res.status(403).json({ error: 'You do not have permission to delete this poll.' });
      return;
    }

    db.prepare('DELETE FROM polls WHERE id = ?').run(pollId);
    options?.onPollsChanged?.(existing.channel_id);
    res.json({ ok: true });
  });

  return router;
}
