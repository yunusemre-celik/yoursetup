import { Router } from 'express';
import type { AppConfig } from '../config.js';
import {
  getAllChannels,
  getAllPublicUsers,
  getChannelMessages,
  getChannelPolls,
  getPollById,
  type AppDb,
  type ChannelRow,
} from '../db.js';
import { createRequireAuth, type AuthedRequest } from '../auth.js';

export function createChannelsRouter(
  db: AppDb,
  config: AppConfig,
  options?: {
    onChannelsChanged?: () => void;
    onPollsChanged?: (channelId: number) => void;
  }
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db, config);

  router.use(requireAuth);

  router.get('/', (_req, res) => {
    res.json({
      channels: getAllChannels(db),
      users: getAllPublicUsers(db),
    });
  });

  router.post('/', (req: AuthedRequest, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: 'Only admins can create channels.' });
      return;
    }

    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const type = req.body?.type;

    if (type !== 'text' && type !== 'voice') {
      res.status(400).json({ error: 'Invalid channel type.' });
      return;
    }

    if (rawName.length < 1 || rawName.length > 32) {
      res.status(400).json({ error: 'Channel name must be 1–32 characters.' });
      return;
    }

    const normalizedName =
      type === 'text'
        ? rawName.toLowerCase().replace(/\s+/g, '-')
        : rawName;

    const maxPos = (
      db
        .prepare('SELECT COALESCE(MAX(position), -1) as m FROM channels WHERE type = ?')
        .get(type) as { m: number }
    ).m;

    const info = db
      .prepare('INSERT INTO channels (name, type, position) VALUES (?, ?, ?)')
      .run(normalizedName, type, maxPos + 1);

    const row = db
      .prepare('SELECT id, name, type, position FROM channels WHERE id = ?')
      .get(Number(info.lastInsertRowid)) as unknown as ChannelRow;

    options?.onChannelsChanged?.();
    res.status(201).json({
      channel: {
        id: row.id,
        name: row.name,
        type: row.type,
        position: row.position,
      },
    });
  });

  router.patch('/:id', (req: AuthedRequest, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: 'Only admins can rename channels.' });
      return;
    }

    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid channel ID.' });
      return;
    }

    const existing = db
      .prepare('SELECT id, name, type, position FROM channels WHERE id = ?')
      .get(id) as ChannelRow | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Channel not found.' });
      return;
    }

    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (rawName.length < 1 || rawName.length > 32) {
      res.status(400).json({ error: 'Channel name must be 1–32 characters.' });
      return;
    }

    const normalizedName =
      existing.type === 'text'
        ? rawName.toLowerCase().replace(/\s+/g, '-')
        : rawName;

    db.prepare('UPDATE channels SET name = ? WHERE id = ?').run(normalizedName, id);
    options?.onChannelsChanged?.();

    res.json({
      channel: {
        id: existing.id,
        name: normalizedName,
        type: existing.type,
        position: existing.position,
      },
    });
  });

  router.delete('/:id', (req: AuthedRequest, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: 'Only admins can delete channels.' });
      return;
    }

    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid channel ID.' });
      return;
    }

    const existing = db
      .prepare('SELECT id, type FROM channels WHERE id = ?')
      .get(id) as { id: number; type: string } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Channel not found.' });
      return;
    }

    const sameTypeCount = (
      db
        .prepare('SELECT COUNT(*) as c FROM channels WHERE type = ?')
        .get(existing.type) as { c: number }
    ).c;

    if (sameTypeCount <= 1) {
      res.status(400).json({ error: 'Cannot delete the last channel of this type.' });
      return;
    }

    db.prepare('DELETE FROM channels WHERE id = ?').run(id);
    options?.onChannelsChanged?.();
    res.json({ ok: true });
  });

  router.get('/:id/messages', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid channel ID.' });
      return;
    }

    const channel = db
      .prepare("SELECT id FROM channels WHERE id = ? AND type = 'text'")
      .get(id);
    if (!channel) {
      res.status(404).json({ error: 'Text channel not found.' });
      return;
    }

    const limit = Number(req.query.limit ?? 100);
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const pinned = req.query.pinned === '1' || req.query.pinned === 'true';

    const messages = getChannelMessages(db, id, {
      limit: Number.isFinite(limit) ? limit : 100,
      q,
      pinned,
    });
    res.json({ messages });
  });

  router.get('/:id/polls', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid channel ID.' });
      return;
    }

    const channel = db
      .prepare("SELECT id FROM channels WHERE id = ? AND type = 'text'")
      .get(id);
    if (!channel) {
      res.status(404).json({ error: 'Text channel not found.' });
      return;
    }

    res.json({ polls: getChannelPolls(db, id) });
  });

  router.post('/:id/polls', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid channel ID.' });
      return;
    }

    const channel = db
      .prepare("SELECT id FROM channels WHERE id = ? AND type = 'text'")
      .get(id);
    if (!channel) {
      res.status(404).json({ error: 'Text channel not found.' });
      return;
    }

    const question =
      typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (question.length < 1 || question.length > 200) {
      res.status(400).json({ error: 'Question must be 1–200 characters.' });
      return;
    }

    const rawOptions = Array.isArray(req.body?.options) ? req.body.options : [];
    const cleanedOptions = rawOptions
      .filter((o: unknown): o is string => typeof o === 'string')
      .map((o: string) => o.trim())
      .filter((o: string) => o.length > 0 && o.length <= 80);

    if (cleanedOptions.length < 2 || cleanedOptions.length > 6) {
      res.status(400).json({ error: 'Poll must have 2–6 valid options.' });
      return;
    }

    const info = db
      .prepare(
        'INSERT INTO polls (channel_id, user_id, question, options_json) VALUES (?, ?, ?, ?)'
      )
      .run(id, req.user!.id, question, JSON.stringify(cleanedOptions));

    const poll = getPollById(db, Number(info.lastInsertRowid));
    options?.onPollsChanged?.(id);
    res.status(201).json({ poll });
  });

  return router;
}
