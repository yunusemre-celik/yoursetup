import http from 'node:http';
import { loadConfig } from './config.js';
import { createDb } from './db.js';
import { createApp } from './app.js';
import { attachSocketServer, type RealtimeHub } from './socket.js';

const config = loadConfig();
const db = createDb(config.dbPath, config.inviteCode);

let hub: RealtimeHub | null = null;

const app = createApp(db, config, {
  onChannelsChanged: () => hub?.broadcastChannels(),
  onUsersChanged: () => hub?.broadcastUsers(),
  onMessageUpdated: (message) => hub?.broadcastMessageUpdate(message),
  onMessageDeleted: (payload) => hub?.broadcastMessageDelete(payload),
  onReactionUpdated: (payload) => hub?.broadcastReactionUpdate(payload),
  onSoundboardChanged: () => hub?.broadcastSoundboard(),
  onPollsChanged: (channelId) => hub?.broadcastPolls(channelId),
});

const server = http.createServer(app);
hub = attachSocketServer(server, db, config);

server.listen(config.port, '0.0.0.0', () => {
  console.log(`[${config.appName.toLowerCase()}] listening on http://0.0.0.0:${config.port}`);
});

function shutdown(): void {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
