import path from 'node:path';

export interface AppConfig {
  appName: string;
  port: number;
  dbPath: string;
  jwtSecret: string;
  inviteCode: string;
  livekitApiKey: string;
  livekitApiSecret: string;
  livekitPublicUrl: string;
  cookieSecure: boolean;
  clientDistPath: string;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const appName = (process.env.APP_NAME ?? 'YourSetup').trim() || 'YourSetup';
  const port = Number(process.env.PORT ?? 3100);
  const dbPath =
    process.env.DB_PATH ?? path.resolve(process.cwd(), 'data', 'app.db');
  const jwtSecret =
    process.env.JWT_SECRET ?? 'dev-only-jwt-secret-change-in-production';
  const inviteCode = process.env.INVITE_CODE ?? 'yoursetup-dev';
  const livekitApiKey = process.env.LIVEKIT_API_KEY ?? 'devkey';
  const livekitApiSecret =
    process.env.LIVEKIT_API_SECRET ?? 'devsecret-change-in-production-32chars';
  const livekitPublicUrl =
    process.env.LIVEKIT_PUBLIC_URL ?? 'ws://localhost:7880';
  const cookieSecure =
    process.env.COOKIE_SECURE !== undefined
      ? process.env.COOKIE_SECURE === 'true'
      : process.env.NODE_ENV === 'production';
  const clientDistPath =
    process.env.CLIENT_DIST_PATH ??
    path.resolve(process.cwd(), '..', 'client', 'dist');

  return {
    appName,
    port,
    dbPath,
    jwtSecret,
    inviteCode,
    livekitApiKey,
    livekitApiSecret,
    livekitPublicUrl,
    cookieSecure,
    clientDistPath,
    ...overrides,
  };
}
