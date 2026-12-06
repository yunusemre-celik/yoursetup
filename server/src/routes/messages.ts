import { Router } from 'express';
import type { AppConfig } from '../config.js';
import {
  getMessageById,
  getMessageReactions,
  type AppDb,
  type Message,
  type MessageReaction,
} from '../db.js';
import { createRequireAuth, type AuthedRequest } from '../auth.js';

export interface MessagesRouterOptions {
  onMessageUpdated?: (message: Message) => void;
  onMessageDeleted?: (payload: { id: number; channelId: number }) => void;
  onReactionUpdated?: (payload: {
    messageId: number;
    channelId: number;
    reactions: MessageReaction[];
  }) => void;
}

export function createMessagesRouter(
  db: AppDb,
  config: AppConfig,
  options?: MessagesRouterOptions
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db, config);

  router.use(requireAuth);

  router.patch('/:id', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Geçersiz mesaj ID.' });
      return;
    }

    const existing = db
      .prepare('SELECT id, user_id, channel_id FROM messages WHERE id = ?')
      .get(id) as { id: number; user_id: number; channel_id: number } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Mesaj bulunamadı.' });
      return;
    }

    if (existing.user_id !== req.user!.id) {
      res.status(403).json({ error: 'Sadece kendi mesajınızı düzenleyebilirsiniz.' });
      return;
    }

    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (content.length < 1 || content.length > 2000) {
      res.status(400).json({ error: 'Mesaj 1–2000 karakter olmalıdır.' });
      return;
    }

    db.prepare(
      "UPDATE messages SET content = ?, edited_at = datetime('now') WHERE id = ?"
    ).run(content, id);

    const updated = getMessageById(db, id);
    if (updated) {
      options?.onMessageUpdated?.(updated);
    }
    res.json({ message: updated });
  });

  router.delete('/:id', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Geçersiz mesaj ID.' });
      return;
    }

    const existing = db
      .prepare('SELECT id, user_id, channel_id FROM messages WHERE id = ?')
      .get(id) as { id: number; user_id: number; channel_id: number } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Mesaj bulunamadı.' });
      return;
    }

    if (existing.user_id !== req.user!.id && !req.user!.isAdmin) {
      res.status(403).json({ error: 'Bu mesajı silme yetkiniz yok.' });
      return;
    }

    db.prepare('DELETE FROM messages WHERE id = ?').run(id);
    options?.onMessageDeleted?.({ id: existing.id, channelId: existing.channel_id });
    res.json({ ok: true });
  });

  router.post('/:id/pin', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Geçersiz mesaj ID.' });
      return;
    }

    const existing = db
      .prepare('SELECT id, pinned FROM messages WHERE id = ?')
      .get(id) as { id: number; pinned: number } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Mesaj bulunamadı.' });
      return;
    }

    const nextPinned = existing.pinned === 1 ? 0 : 1;
    db.prepare('UPDATE messages SET pinned = ? WHERE id = ?').run(nextPinned, id);

    const updated = getMessageById(db, id);
    if (updated) {
      options?.onMessageUpdated?.(updated);
    }
    res.json({ message: updated });
  });

  router.post('/:id/reactions', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Geçersiz mesaj ID.' });
      return;
    }

    const existing = db
      .prepare('SELECT id, channel_id FROM messages WHERE id = ?')
      .get(id) as { id: number; channel_id: number } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Mesaj bulunamadı.' });
      return;
    }

    const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim() : '';
    if (emoji.length < 1 || emoji.length > 8) {
      res.status(400).json({ error: 'Emoji 1–8 karakter olmalıdır.' });
      return;
    }

    const userId = req.user!.id;
    const hasReaction = db
      .prepare(
        'SELECT 1 FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?'
      )
      .get(id, userId, emoji);

    if (hasReaction) {
      db.prepare(
        'DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?'
      ).run(id, userId, emoji);
    } else {
      db.prepare(
        'INSERT INTO reactions (message_id, user_id, emoji) VALUES (?, ?, ?)'
      ).run(id, userId, emoji);
    }

    const reactions = getMessageReactions(db, id);
    const payload = { messageId: id, channelId: existing.channel_id, reactions };
    options?.onReactionUpdated?.(payload);
    res.json(payload);
  });

  return router;
}
