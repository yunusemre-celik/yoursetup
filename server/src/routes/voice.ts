import { Router } from 'express';
import { AccessToken, TrackSource } from 'livekit-server-sdk';
import type { AppConfig } from '../config.js';
import type { AppDb } from '../db.js';
import { createRequireAuth, type AuthedRequest } from '../auth.js';

export function createVoiceRouter(
  db: AppDb,
  config: AppConfig
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db, config);

  router.use(requireAuth);

  router.post('/token', async (req: AuthedRequest, res) => {
    const channelId = Number(req.body?.channelId);
    if (!Number.isInteger(channelId) || channelId <= 0) {
      res.status(400).json({ error: 'Invalid voice channel.' });
      return;
    }

    const channel = db
      .prepare("SELECT id, name FROM channels WHERE id = ? AND type = 'voice'")
      .get(channelId) as { id: number; name: string } | undefined;

    if (!channel) {
      res.status(404).json({ error: 'Voice channel not found.' });
      return;
    }

    const user = req.user!;
    const roomName = `voice-${channel.id}`;

    const at = new AccessToken(config.livekitApiKey, config.livekitApiSecret, {
      identity: String(user.id),
      name: user.username,
      ttl: '6h',
      metadata: JSON.stringify({ avatarColor: user.avatarColor }),
    });

    // Enforce microphone + screen share only at the LiveKit token level (strictly NO camera).
    at.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
      canPublishSources: [
        TrackSource.MICROPHONE,
        TrackSource.SCREEN_SHARE,
        TrackSource.SCREEN_SHARE_AUDIO,
      ],
    });

    const token = await at.toJwt();
    res.json({
      token,
      url: config.livekitPublicUrl,
      roomName,
    });
  });

  return router;
}
