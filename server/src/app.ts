import fs from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import cookieParser from 'cookie-parser';
import type { AppConfig } from './config.js';
import {
  ensureInviteCodeSeeded,
  type AppDb,
  type Message,
  type MessageReaction,
} from './db.js';
import { createAuthRouter } from './routes/auth.js';
import { createChannelsRouter } from './routes/channels.js';
import { createVoiceRouter } from './routes/voice.js';
import { createMessagesRouter } from './routes/messages.js';
import { createDmsRouter } from './routes/dms.js';
import { createSoundboardRouter } from './routes/soundboard.js';
import { createLinkPreviewRouter } from './routes/linkPreview.js';
import { createAdminRouter } from './routes/admin.js';
import { createPollsRouter } from './routes/polls.js';
import { createEconomyRouter } from './routes/economy.js';

export interface CreateAppOptions {
  rateLimitMax?: number;
  onChannelsChanged?: () => void;
  onUsersChanged?: () => void;
  onMessageUpdated?: (message: Message) => void;
  onMessageDeleted?: (payload: { id: number; channelId: number }) => void;
  onReactionUpdated?: (payload: {
    messageId: number;
    channelId: number;
    reactions: MessageReaction[];
  }) => void;
  onSoundboardChanged?: () => void;
  onPollsChanged?: (channelId: number) => void;
}

export function createApp(
  db: AppDb,
  config: AppConfig,
  options?: CreateAppOptions
): Express {
  ensureInviteCodeSeeded(db, config.inviteCode);

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=()');
    next();
  });
  app.use(cookieParser());

  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send('User-agent: *\nDisallow: /\n');
  });

  // Soundboard gets a route-specific 512kb JSON limit (for base64 audio up to 250KB)
  app.use(
    '/api/soundboard',
    express.json({ limit: '512kb' }),
    createSoundboardRouter(db, config, {
      onSoundboardChanged: options?.onSoundboardChanged,
    })
  );

  // Global strict 64kb JSON limit for all other routes
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/config', (_req, res) => {
    res.json({ appName: config.appName });
  });

  app.use(
    '/api/auth',
    createAuthRouter(db, config, {
      rateLimitMax: options?.rateLimitMax,
      onUsersChanged: options?.onUsersChanged,
    })
  );
  app.use(
    '/api/channels',
    createChannelsRouter(db, config, {
      onChannelsChanged: options?.onChannelsChanged,
      onPollsChanged: options?.onPollsChanged,
    })
  );
  app.use(
    '/api/polls',
    createPollsRouter(db, config, {
      onPollsChanged: options?.onPollsChanged,
    })
  );
  app.use(
    '/api/messages',
    createMessagesRouter(db, config, {
      onMessageUpdated: options?.onMessageUpdated,
      onMessageDeleted: options?.onMessageDeleted,
      onReactionUpdated: options?.onReactionUpdated,
    })
  );
  app.use('/api/dms', createDmsRouter(db, config));
  app.use('/api/link-preview', createLinkPreviewRouter(db, config));
  app.use(
    '/api/admin',
    createAdminRouter(db, config, {
      onUsersChanged: options?.onUsersChanged,
    })
  );
  app.use('/api/voice', createVoiceRouter(db, config));
  app.use('/api/economy', createEconomyRouter(db, config));

  // Serve built React frontend in production if present
  const indexHtml = path.join(config.clientDistPath, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(config.clientDistPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
        next();
        return;
      }
      res.sendFile(indexHtml);
    });
  }

  return app;
}
