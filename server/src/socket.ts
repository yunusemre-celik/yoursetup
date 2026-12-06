import crypto from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import type { AppConfig } from './config.js';
import {
  getAllChannels,
  getAllPublicUsers,
  getAllSounds,
  getChannelPolls,
  getMessageById,
  getUserById,
  type AppDb,
  type DmMessage,
  type Message,
  type MessageReaction,
  type PublicUser,
} from './db.js';
import { resolveUserFromCookie, SESSION_COOKIE_NAME } from './auth.js';
import { isValidUnoColor, UnoGame } from './games/uno.js';

export interface VoiceMember {
  userId: number;
  username: string;
  avatarColor: string;
  muted: boolean;
  deafened: boolean;
}

export interface WatchItem {
  id: string;
  videoId: string;
  title: string;
  addedBy: string;
}

export interface WatchState {
  queue: WatchItem[];
  currentItemId: string | null;
  playing: boolean;
  baseTime: number;
  updatedAt: number;
}

export interface WhiteboardStroke {
  id: string;
  userId: number;
  color: string;
  size: number;
  points: Array<[number, number]>;
}

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const MAX_WATCH_QUEUE = 50;
const MAX_WB_STROKES = 500;

export function extractYouTubeVideoId(rawUrl: string): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  let candidate: string | null = null;

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    candidate = seg;
  } else if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com'
  ) {
    if (parsed.pathname === '/watch') {
      candidate = parsed.searchParams.get('v');
    } else if (parsed.pathname.startsWith('/shorts/')) {
      candidate = parsed.pathname.slice('/shorts/'.length).split('/')[0] ?? '';
    } else if (parsed.pathname.startsWith('/embed/')) {
      candidate = parsed.pathname.slice('/embed/'.length).split('/')[0] ?? '';
    }
  } else {
    return null;
  }

  if (!candidate || !YT_ID_RE.test(candidate)) return null;
  return candidate;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export interface RealtimeHub {
  io: SocketIOServer;
  broadcastChannels: () => void;
  broadcastUsers: () => void;
  broadcastMessageUpdate: (message: Message) => void;
  broadcastMessageDelete: (payload: { id: number; channelId: number }) => void;
  broadcastReactionUpdate: (payload: {
    messageId: number;
    channelId: number;
    reactions: MessageReaction[];
  }) => void;
  broadcastSoundboard: () => void;
  broadcastPolls: (channelId: number) => void;
  getVoiceStateSnapshot: () => Record<number, VoiceMember[]>;
}

export function attachSocketServer(
  httpServer: HttpServer,
  db: AppDb,
  config: AppConfig
): RealtimeHub {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: true,
      credentials: true,
    },
  });

  // userId -> set of active socketIds
  const onlineSockets = new Map<number, Set<string>>();
  // socketId -> { channelId, member }
  const socketVoiceMap = new Map<
    string,
    { channelId: number; member: VoiceMember }
  >();

  // In-memory activity states (zero disk)
  const unoGame = new UnoGame();
  const watchState: WatchState = {
    queue: [],
    currentItemId: null,
    playing: false,
    baseTime: 0,
    updatedAt: Date.now(),
  };
  const wbStrokes: WhiteboardStroke[] = [];

  function getOnlineUserIds(): number[] {
    return Array.from(onlineSockets.keys());
  }

  function getVoiceStateSnapshot(): Record<number, VoiceMember[]> {
    const byChannel: Record<number, Map<number, VoiceMember>> = {};
    for (const entry of socketVoiceMap.values()) {
      if (!byChannel[entry.channelId]) {
        byChannel[entry.channelId] = new Map();
      }
      byChannel[entry.channelId].set(entry.member.userId, entry.member);
    }
    const result: Record<number, VoiceMember[]> = {};
    for (const [channelIdStr, membersMap] of Object.entries(byChannel)) {
      result[Number(channelIdStr)] = Array.from(membersMap.values());
    }
    return result;
  }

  function broadcastPresence(): void {
    io.emit('presence:update', getOnlineUserIds());
  }

  function broadcastVoiceState(): void {
    io.emit('voice:state', getVoiceStateSnapshot());
  }

  function broadcastChannels(): void {
    io.emit('channels:update', getAllChannels(db));
  }

  function broadcastUsers(): void {
    io.emit('users:update', getAllPublicUsers(db));
  }

  function broadcastMessageUpdate(message: Message): void {
    io.emit('message:update', message);
  }

  function broadcastMessageDelete(payload: { id: number; channelId: number }): void {
    io.emit('message:delete', payload);
  }

  function broadcastReactionUpdate(payload: {
    messageId: number;
    channelId: number;
    reactions: MessageReaction[];
  }): void {
    io.emit('reaction:update', payload);
  }

  function broadcastSoundboard(): void {
    io.emit('soundboard:update', getAllSounds(db));
  }

  function broadcastPolls(channelId: number): void {
    io.emit('polls:update', {
      channelId,
      polls: getChannelPolls(db, channelId),
    });
  }

  function broadcastUnoState(): void {
    for (const sock of io.sockets.sockets.values()) {
      const sockUser = (sock.data as { user?: PublicUser }).user;
      if (sockUser) {
        sock.emit('uno:state', unoGame.getPublicStateFor(sockUser.id));
      }
    }
  }

  function broadcastWatchState(): void {
    io.emit('watch:state', watchState);
  }

  io.use((socket, next) => {
    const cookies = parseCookies(socket.handshake.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    const user = resolveUserFromCookie(token, db, config.jwtSecret);
    if (!user) {
      next(new Error('UNAUTHORIZED'));
      return;
    }
    (socket.data as { user: PublicUser }).user = user;
    next();
  });

  io.on('connection', (socket) => {
    const user = (socket.data as { user: PublicUser }).user;

    let userSockets = onlineSockets.get(user.id);
    if (!userSockets) {
      userSockets = new Set();
      onlineSockets.set(user.id, userSockets);
    }
    userSockets.add(socket.id);

    // Send initial snapshots to the newly connected client
    socket.emit('presence:update', getOnlineUserIds());
    socket.emit('voice:state', getVoiceStateSnapshot());
    broadcastPresence();

    socket.on(
      'message:send',
      (
        payload: { channelId?: unknown; content?: unknown; replyToId?: unknown },
        ack?: (res: { ok: boolean; error?: string; message?: Message }) => void
      ) => {
        const channelId = Number(payload?.channelId);
        const content =
          typeof payload?.content === 'string' ? payload.content.trim() : '';

        if (!Number.isInteger(channelId) || channelId <= 0) {
          ack?.({ ok: false, error: 'Geçersiz kanal.' });
          return;
        }
        if (content.length === 0 || content.length > 2000) {
          ack?.({ ok: false, error: 'Mesaj 1–2000 karakter olmalıdır.' });
          return;
        }

        const channel = db
          .prepare("SELECT id FROM channels WHERE id = ? AND type = 'text'")
          .get(channelId);
        if (!channel) {
          ack?.({ ok: false, error: 'Metin kanalı bulunamadı.' });
          return;
        }

        let validReplyToId: number | null = null;
        if (payload?.replyToId !== undefined && payload?.replyToId !== null) {
          const parsedReplyId = Number(payload.replyToId);
          if (Number.isInteger(parsedReplyId) && parsedReplyId > 0) {
            const replyRow = db
              .prepare('SELECT id FROM messages WHERE id = ? AND channel_id = ?')
              .get(parsedReplyId, channelId);
            if (replyRow) {
              validReplyToId = parsedReplyId;
            }
          }
        }

        const info = db
          .prepare(
            'INSERT INTO messages (channel_id, user_id, content, reply_to_id) VALUES (?, ?, ?, ?)'
          )
          .run(channelId, user.id, content, validReplyToId);

        const message = getMessageById(db, Number(info.lastInsertRowid));
        if (!message) {
          ack?.({ ok: false, error: 'Mesaj kaydedilemedi.' });
          return;
        }

        io.emit('message:new', message);
        ack?.({ ok: true, message });
      }
    );

    socket.on('typing:start', (payload: { channelId?: unknown }) => {
      const channelId = Number(payload?.channelId);
      if (!Number.isInteger(channelId) || channelId <= 0) return;

      const freshUser = getUserById(db, user.id) ?? user;
      socket.broadcast.emit('typing:update', {
        channelId,
        userId: freshUser.id,
        username: freshUser.username,
        displayName: freshUser.displayName,
      });
    });

    socket.on(
      'dm:send',
      (
        payload: { receiverId?: unknown; content?: unknown },
        ack?: (res: { ok: boolean; error?: string; message?: DmMessage }) => void
      ) => {
        const receiverId = Number(payload?.receiverId);
        const content =
          typeof payload?.content === 'string' ? payload.content.trim() : '';

        if (!Number.isInteger(receiverId) || receiverId <= 0) {
          ack?.({ ok: false, error: 'Geçersiz alıcı.' });
          return;
        }
        if (content.length === 0 || content.length > 2000) {
          ack?.({ ok: false, error: 'Mesaj 1–2000 karakter olmalıdır.' });
          return;
        }

        const receiver = db
          .prepare('SELECT id FROM users WHERE id = ?')
          .get(receiverId);
        if (!receiver) {
          ack?.({ ok: false, error: 'Alıcı bulunamadı.' });
          return;
        }

        const info = db
          .prepare(
            'INSERT INTO dm_messages (sender_id, receiver_id, content) VALUES (?, ?, ?)'
          )
          .run(user.id, receiverId, content);

        const row = db
          .prepare('SELECT id, created_at FROM dm_messages WHERE id = ?')
          .get(Number(info.lastInsertRowid)) as unknown as {
          id: number;
          created_at: string;
        };

        const freshSender = getUserById(db, user.id) ?? user;
        const dm: DmMessage = {
          id: row.id,
          senderId: freshSender.id,
          receiverId,
          senderUsername: freshSender.username,
          senderDisplayName: freshSender.displayName,
          senderAvatarColor: freshSender.avatarColor,
          content,
          createdAt: row.created_at,
        };

        const targetSocketIds = new Set<string>();
        for (const sid of onlineSockets.get(user.id) ?? []) {
          targetSocketIds.add(sid);
        }
        for (const sid of onlineSockets.get(receiverId) ?? []) {
          targetSocketIds.add(sid);
        }
        for (const sid of targetSocketIds) {
          io.to(sid).emit('dm:new', dm);
        }

        ack?.({ ok: true, message: dm });
      }
    );

    socket.on(
      'soundboard:play',
      (payload: { channelId?: unknown; soundId?: unknown; builtinId?: unknown }) => {
        const channelId = Number(payload?.channelId);
        if (!Number.isInteger(channelId) || channelId <= 0) return;

        // Verify sender is currently in this voice channel
        const voiceEntry = socketVoiceMap.get(socket.id);
        if (!voiceEntry || voiceEntry.channelId !== channelId) return;

        const soundId =
          payload?.soundId !== undefined && payload?.soundId !== null
            ? Number(payload.soundId)
            : undefined;
        const builtinId =
          typeof payload?.builtinId === 'string' && payload.builtinId.trim().length > 0
            ? payload.builtinId.trim().slice(0, 32)
            : undefined;

        if (
          (soundId === undefined || !Number.isInteger(soundId) || soundId <= 0) &&
          !builtinId
        ) {
          return;
        }

        io.emit('soundboard:played', {
          channelId,
          soundId: soundId && Number.isInteger(soundId) && soundId > 0 ? soundId : undefined,
          builtinId,
          username: user.username,
        });
      }
    );

    // ─── UNO Game Events ────────────────────────────────────────────────
    socket.on('uno:get', () => {
      socket.emit('uno:state', unoGame.getPublicStateFor(user.id));
    });

    socket.on('uno:join', (ack?: (res: { ok: boolean; error?: string }) => void) => {
      const freshUser = getUserById(db, user.id) ?? user;
      const res = unoGame.join({
        userId: freshUser.id,
        username: freshUser.username,
        displayName: freshUser.displayName,
        avatarColor: freshUser.avatarColor,
      });
      if (res.ok) broadcastUnoState();
      if (typeof ack === 'function') ack(res);
    });

    socket.on('uno:leave', (ack?: (res: { ok: boolean }) => void) => {
      const res = unoGame.leave(user.id);
      broadcastUnoState();
      if (typeof ack === 'function') ack(res);
    });

    socket.on(
      'uno:settings',
      (
        payload: { stacking?: unknown },
        ack?: (res: { ok: boolean; error?: string }) => void
      ) => {
        const res = unoGame.setStacking(Boolean(payload?.stacking));
        if (res.ok) broadcastUnoState();
        if (typeof ack === 'function') ack(res);
      }
    );

    socket.on('uno:start', (ack?: (res: { ok: boolean; error?: string }) => void) => {
      const res = unoGame.start(user.id);
      if (res.ok) broadcastUnoState();
      if (typeof ack === 'function') ack(res);
    });

    socket.on(
      'uno:play',
      (
        payload: { cardId?: unknown; chosenColor?: unknown },
        ack?: (res: { ok: boolean; error?: string }) => void
      ) => {
        const cardId = typeof payload?.cardId === 'string' ? payload.cardId : '';
        const chosenColor = isValidUnoColor(payload?.chosenColor)
          ? payload.chosenColor
          : undefined;
        const res = unoGame.playCard(user.id, cardId, chosenColor);
        if (res.ok) broadcastUnoState();
        if (typeof ack === 'function') ack(res);
      }
    );

    socket.on('uno:draw', (ack?: (res: { ok: boolean; error?: string }) => void) => {
      const res = unoGame.drawCard(user.id);
      if (res.ok) broadcastUnoState();
      if (typeof ack === 'function') ack({ ok: res.ok, error: res.error });
    });

    socket.on('uno:uno', (ack?: (res: { ok: boolean; error?: string }) => void) => {
      const res = unoGame.callUno(user.id);
      if (res.ok) broadcastUnoState();
      if (typeof ack === 'function') ack(res);
    });

    socket.on(
      'uno:catch',
      (
        payload: { targetUserId?: unknown },
        ack?: (res: { ok: boolean; error?: string }) => void
      ) => {
        const targetUserId = Number(payload?.targetUserId);
        const res = unoGame.catchUno(user.id, targetUserId);
        if (res.ok) broadcastUnoState();
        if (typeof ack === 'function') ack(res);
      }
    );

    socket.on('uno:reset', () => {
      unoGame.reset();
      broadcastUnoState();
    });

    // ─── Watch Together (YouTube Sync) Events ───────────────────────────
    socket.on('watch:get', () => {
      socket.emit('watch:state', watchState);
    });

    socket.on(
      'watch:add',
      (
        payload: { url?: unknown; title?: unknown },
        ack?: (res: { ok: boolean; error?: string }) => void
      ) => {
        if (watchState.queue.length >= MAX_WATCH_QUEUE) {
          if (typeof ack === 'function') {
            ack({ ok: false, error: `Kuyruk dolu (en fazla ${MAX_WATCH_QUEUE} video).` });
          }
          return;
        }
        const rawUrl = typeof payload?.url === 'string' ? payload.url : '';
        const videoId = extractYouTubeVideoId(rawUrl);
        if (!videoId) {
          if (typeof ack === 'function') {
            ack({ ok: false, error: 'Geçerli bir YouTube bağlantısı girin.' });
          }
          return;
        }
        const rawTitle =
          typeof payload?.title === 'string' ? payload.title.trim().slice(0, 100) : '';
        const freshUser = getUserById(db, user.id) ?? user;
        const item: WatchItem = {
          id: crypto.randomUUID(),
          videoId,
          title: rawTitle || `YouTube (${videoId})`,
          addedBy: freshUser.displayName,
        };
        watchState.queue.push(item);
        if (!watchState.currentItemId) {
          watchState.currentItemId = item.id;
          watchState.playing = true;
          watchState.baseTime = 0;
          watchState.updatedAt = Date.now();
        }
        broadcastWatchState();
        if (typeof ack === 'function') ack({ ok: true });
      }
    );

    socket.on('watch:remove', (payload: { itemId?: unknown }) => {
      const itemId = typeof payload?.itemId === 'string' ? payload.itemId : '';
      const idx = watchState.queue.findIndex((i) => i.id === itemId);
      if (idx === -1) return;
      watchState.queue.splice(idx, 1);
      if (watchState.currentItemId === itemId) {
        const nextItem = watchState.queue[idx] ?? watchState.queue[0] ?? null;
        watchState.currentItemId = nextItem ? nextItem.id : null;
        watchState.baseTime = 0;
        watchState.playing = Boolean(nextItem);
        watchState.updatedAt = Date.now();
      }
      broadcastWatchState();
    });

    socket.on('watch:play', (payload: { time?: unknown }) => {
      const t = Number(payload?.time);
      watchState.playing = true;
      watchState.baseTime = Number.isFinite(t) && t >= 0 ? t : watchState.baseTime;
      watchState.updatedAt = Date.now();
      broadcastWatchState();
    });

    socket.on('watch:pause', (payload: { time?: unknown }) => {
      const t = Number(payload?.time);
      watchState.playing = false;
      watchState.baseTime = Number.isFinite(t) && t >= 0 ? t : watchState.baseTime;
      watchState.updatedAt = Date.now();
      broadcastWatchState();
    });

    socket.on('watch:seek', (payload: { time?: unknown }) => {
      const t = Number(payload?.time);
      if (!Number.isFinite(t) || t < 0) return;
      watchState.baseTime = t;
      watchState.updatedAt = Date.now();
      broadcastWatchState();
    });

    socket.on('watch:next', () => {
      if (watchState.queue.length === 0) return;
      const curIdx = watchState.queue.findIndex((i) => i.id === watchState.currentItemId);
      const nextIdx = curIdx >= 0 ? (curIdx + 1) % watchState.queue.length : 0;
      watchState.currentItemId = watchState.queue[nextIdx].id;
      watchState.baseTime = 0;
      watchState.playing = true;
      watchState.updatedAt = Date.now();
      broadcastWatchState();
    });

    socket.on('watch:select', (payload: { itemId?: unknown }) => {
      const itemId = typeof payload?.itemId === 'string' ? payload.itemId : '';
      if (!watchState.queue.some((i) => i.id === itemId)) return;
      watchState.currentItemId = itemId;
      watchState.baseTime = 0;
      watchState.playing = true;
      watchState.updatedAt = Date.now();
      broadcastWatchState();
    });

    socket.on('watch:clear', () => {
      watchState.queue = [];
      watchState.currentItemId = null;
      watchState.playing = false;
      watchState.baseTime = 0;
      watchState.updatedAt = Date.now();
      broadcastWatchState();
    });

    // ─── Collaborative Whiteboard Events ────────────────────────────────
    socket.on('wb:get', () => {
      socket.emit('wb:state', wbStrokes);
    });

    socket.on(
      'wb:stroke',
      (payload: { id?: unknown; color?: unknown; size?: unknown; points?: unknown }) => {
        const id =
          typeof payload?.id === 'string' && payload.id.trim().length > 0
            ? payload.id.trim().slice(0, 64)
            : crypto.randomUUID();
        const color =
          typeof payload?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(payload.color)
            ? payload.color
            : '#ffffff';
        const rawSize = Number(payload?.size);
        const size = Number.isFinite(rawSize) ? Math.min(Math.max(rawSize, 1), 40) : 4;

        if (!Array.isArray(payload?.points) || payload.points.length === 0) return;
        const points: Array<[number, number]> = [];
        for (const pt of payload.points.slice(0, 500)) {
          if (
            Array.isArray(pt) &&
            pt.length === 2 &&
            typeof pt[0] === 'number' &&
            typeof pt[1] === 'number' &&
            Number.isFinite(pt[0]) &&
            Number.isFinite(pt[1])
          ) {
            points.push([
              Math.min(Math.max(pt[0], 0), 1),
              Math.min(Math.max(pt[1], 0), 1),
            ]);
          }
        }
        if (points.length === 0) return;

        const stroke: WhiteboardStroke = {
          id,
          userId: user.id,
          color,
          size,
          points,
        };
        wbStrokes.push(stroke);
        if (wbStrokes.length > MAX_WB_STROKES) {
          wbStrokes.splice(0, wbStrokes.length - MAX_WB_STROKES);
        }
        socket.broadcast.emit('wb:stroke', stroke);
      }
    );

    socket.on('wb:undo', () => {
      for (let i = wbStrokes.length - 1; i >= 0; i--) {
        if (wbStrokes[i].userId === user.id) {
          wbStrokes.splice(i, 1);
          io.emit('wb:state', wbStrokes);
          return;
        }
      }
    });

    socket.on('wb:clear', () => {
      wbStrokes.length = 0;
      io.emit('wb:state', wbStrokes);
    });

    // ─── Voice Presence Events ──────────────────────────────────────────
    socket.on(
      'voice:join',
      (payload: { channelId?: unknown; muted?: unknown; deafened?: unknown }) => {
        const channelId = Number(payload?.channelId);
        if (!Number.isInteger(channelId) || channelId <= 0) return;

        const channel = db
          .prepare("SELECT id FROM channels WHERE id = ? AND type = 'voice'")
          .get(channelId);
        if (!channel) return;

        const freshUser = getUserById(db, user.id) ?? user;
        socketVoiceMap.set(socket.id, {
          channelId,
          member: {
            userId: freshUser.id,
            username: freshUser.username,
            avatarColor: freshUser.avatarColor,
            muted: Boolean(payload?.muted),
            deafened: Boolean(payload?.deafened),
          },
        });
        broadcastVoiceState();
      }
    );

    socket.on(
      'voice:mute-state',
      (payload: { muted?: unknown; deafened?: unknown }) => {
        const existing = socketVoiceMap.get(socket.id);
        if (!existing) return;
        existing.member.muted = Boolean(payload?.muted);
        existing.member.deafened = Boolean(payload?.deafened);
        broadcastVoiceState();
      }
    );

    socket.on('voice:leave', () => {
      if (socketVoiceMap.delete(socket.id)) {
        broadcastVoiceState();
      }
    });

    socket.on('disconnect', () => {
      const set = onlineSockets.get(user.id);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          onlineSockets.delete(user.id);
        }
      }
      const wasInVoice = socketVoiceMap.delete(socket.id);
      broadcastPresence();
      if (wasInVoice) {
        broadcastVoiceState();
      }
    });
  });

  return {
    io,
    broadcastChannels,
    broadcastUsers,
    broadcastMessageUpdate,
    broadcastMessageDelete,
    broadcastReactionUpdate,
    broadcastSoundboard,
    broadcastPolls,
    getVoiceStateSnapshot,
  };
}
