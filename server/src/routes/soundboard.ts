import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router, type Response } from 'express';
import type { AppConfig } from '../config.js';
import { getAllSounds, type AppDb } from '../db.js';
import { createRequireAuth, type AuthedRequest } from '../auth.js';

const MAX_DISK_SOUNDS = 20;
const MAX_TOTAL_SOUNDS = 40;
const MAX_SOUND_BYTES = 256_000; // 250 KB
const MYINSTANTS_HTML_MAX_BYTES = 307_200; // 300 KB
const MYINSTANTS_FETCH_TIMEOUT_MS = 6_000;
const MYINSTANTS_STREAM_TIMEOUT_MS = 12_000;
const MYINSTANTS_MAX_RESULTS = 20;

export interface MyInstantsResult {
  name: string;
  audioUrl: string;
}

interface DetectedAudio {
  mimeType: string;
  ext: string;
}

export function detectAudioMagic(buf: Buffer): DetectedAudio | null {
  if (buf.length < 4) return null;

  // MP3: ID3 tag or MPEG frame sync (0xFF + (b[1] & 0xE0) === 0xE0)
  if (
    (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) ||
    (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
  ) {
    return { mimeType: 'audio/mpeg', ext: 'mp3' };
  }

  // WAV: RIFF....WAVE
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x41 &&
    buf[10] === 0x56 &&
    buf[11] === 0x45
  ) {
    return { mimeType: 'audio/wav', ext: 'wav' };
  }

  // OGG: OggS
  if (buf[0] === 0x4f && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53) {
    return { mimeType: 'audio/ogg', ext: 'ogg' };
  }

  // WebM: EBML header 0x1A 0x45 0xDF 0xA3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { mimeType: 'audio/webm', ext: 'webm' };
  }

  return null;
}

export function parseMyInstantsAudioUrl(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password || parsed.port) return null;
  if (parsed.search || parsed.hash) return null;

  const host = parsed.hostname.toLowerCase();
  if (host !== 'myinstants.com' && host !== 'www.myinstants.com') return null;

  if (!/^\/media\/sounds\/[A-Za-z0-9._~%-]+\.mp3$/i.test(parsed.pathname)) {
    return null;
  }
  if (parsed.pathname.includes('..')) return null;

  const segment = parsed.pathname.slice('/media/sounds/'.length);
  try {
    const decoded = decodeURIComponent(segment);
    if (decoded.includes('..') || decoded.includes('/') || decoded.includes('\\')) {
      return null;
    }
  } catch {
    return null;
  }

  return `https://www.myinstants.com${parsed.pathname}`;
}

export function parseMyInstantsPageUrl(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password || parsed.port) return null;
  if (parsed.search || parsed.hash) return null;

  const host = parsed.hostname.toLowerCase();
  if (host !== 'myinstants.com' && host !== 'www.myinstants.com') return null;

  const match = parsed.pathname.match(/^\/([a-z]{2})\/instant\/([a-z0-9][a-z0-9_-]*)\/?$/i);
  if (!match) return null;

  const lang = match[1].toLowerCase();
  const slug = match[2];
  return `https://www.myinstants.com/${lang}/instant/${slug}/`;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function deriveNameFromAudioUrl(audioUrl: string): string {
  const base = audioUrl.split('/').pop() ?? 'sound';
  let decoded = base.replace(/\.mp3$/i, '');
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // keep raw
  }
  const cleaned = decoded.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (cleaned || 'Sound').slice(0, 32);
}

export function extractMyInstantsResults(html: string): MyInstantsResult[] {
  if (!html) return [];

  const results: MyInstantsResult[] = [];
  const seen = new Set<string>();

  const playRe = /play\(\s*(?:'|"|&#39;)(\/media\/sounds\/[^'"&<>]+\.mp3)(?:'|"|&#39;)/gi;
  let match: RegExpExecArray | null;

  while ((match = playRe.exec(html)) !== null) {
    if (results.length >= MYINSTANTS_MAX_RESULTS) break;

    const rawPath = match[1];
    const audioUrl = parseMyInstantsAudioUrl(`https://www.myinstants.com${rawPath}`);
    if (!audioUrl || seen.has(audioUrl)) continue;
    seen.add(audioUrl);

    // Search forward in a bounded window for the matching instant-link title
    const afterChunk = html.slice(match.index, match.index + 1500);
    let name = '';

    const linkMatch = afterChunk.match(
      /<a[^>]*class=["'][^"']*instant-link[^"']*["'][^>]*>([\s\S]*?)<\/a>/i
    );
    if (linkMatch?.[1]) {
      name = decodeHtmlEntities(linkMatch[1]);
    }

    if (!name) {
      const titleMatch = afterChunk.match(/title=["']Play\s+([^"']+?)\s+sound["']/i);
      if (titleMatch?.[1]) {
        name = decodeHtmlEntities(titleMatch[1]);
      }
    }

    if (!name) {
      name = deriveNameFromAudioUrl(audioUrl);
    }

    results.push({
      name: name.slice(0, 60),
      audioUrl,
    });
  }

  return results;
}

async function readTextUpTo(res: globalThis.Response, maxBytes: number): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

async function streamMyInstantsAudio(audioUrl: string, res: Response): Promise<void> {
  const upstream = await fetch(audioUrl, {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(MYINSTANTS_STREAM_TIMEOUT_MS),
    headers: {
      'User-Agent': 'YourSetupBot/1.0',
      Accept: 'audio/mpeg, audio/*;q=0.9',
    },
  });

  if (!upstream.ok || !upstream.body) {
    res.status(502).json({ error: 'Failed to fetch audio stream.' });
    return;
  }

  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=3600');

  const reader = upstream.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        if (!res.write(Buffer.from(value))) {
          await new Promise<void>((resolve) => res.once('drain', resolve));
        }
      }
    }
    res.end();
  } catch {
    reader.cancel().catch(() => {});
    if (!res.headersSent) {
      res.status(502).json({ error: 'Audio stream interrupted.' });
    } else {
      res.end();
    }
  }
}

function resolveSoundsDir(dbPath: string): string {
  if (dbPath === ':memory:') {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'yoursetup-sounds-'));
  }
  const dir = path.join(path.dirname(dbPath), 'sounds');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function createSoundboardRouter(
  db: AppDb,
  config: AppConfig,
  options?: { onSoundboardChanged?: () => void }
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db, config);
  const soundsDir = resolveSoundsDir(config.dbPath);

  router.use(requireAuth);

  router.get('/', (_req, res) => {
    res.json({ sounds: getAllSounds(db) });
  });

  router.get('/myinstants/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 1 || q.length > 60) {
      res.status(400).json({ error: 'Search query must be 1–60 characters.' });
      return;
    }

    try {
      const searchUrl = `https://www.myinstants.com/en/search/?name=${encodeURIComponent(q)}`;
      const upstream = await fetch(searchUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(MYINSTANTS_FETCH_TIMEOUT_MS),
        headers: {
          'User-Agent': 'YourSetupBot/1.0',
          Accept: 'text/html,application/xhtml+xml',
        },
      });

      if (!upstream.ok) {
        res.status(502).json({ error: 'MyInstants search did not respond.' });
        return;
      }

      const html = await readTextUpTo(upstream, MYINSTANTS_HTML_MAX_BYTES);
      const results = extractMyInstantsResults(html);
      res.json({ results });
    } catch {
      res.status(502).json({ error: 'MyInstants search failed.' });
    }
  });

  router.get('/myinstants/preview', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const audioUrl = parseMyInstantsAudioUrl(rawUrl);
    if (!audioUrl) {
      res.status(400).json({ error: 'Invalid MyInstants audio URL.' });
      return;
    }

    try {
      await streamMyInstantsAudio(audioUrl, res);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Failed to fetch MyInstants preview.' });
      }
    }
  });

  router.post('/link', async (req: AuthedRequest, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';

    if (rawName.length > 32) {
      res.status(400).json({ error: 'Sound name can be at most 32 characters.' });
      return;
    }

    const totalCount = (
      db.prepare('SELECT COUNT(*) as c FROM soundboard').get() as { c: number }
    ).c;
    if (totalCount >= MAX_TOTAL_SOUNDS) {
      res.status(400).json({ error: `At most ${MAX_TOTAL_SOUNDS} sounds can be added.` });
      return;
    }

    let audioUrl = parseMyInstantsAudioUrl(rawUrl);
    let derivedName = '';

    if (!audioUrl) {
      const pageUrl = parseMyInstantsPageUrl(rawUrl);
      if (!pageUrl) {
        res.status(400).json({
          error: 'Only valid myinstants.com audio or page URLs are supported.',
        });
        return;
      }

      try {
        const upstream = await fetch(pageUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(MYINSTANTS_FETCH_TIMEOUT_MS),
          headers: {
            'User-Agent': 'YourSetupBot/1.0',
            Accept: 'text/html,application/xhtml+xml',
          },
        });
        if (!upstream.ok) {
          res.status(502).json({ error: 'Failed to fetch MyInstants page.' });
          return;
        }
        const html = await readTextUpTo(upstream, MYINSTANTS_HTML_MAX_BYTES);
        const extracted = extractMyInstantsResults(html);
        if (extracted.length === 0) {
          res.status(400).json({ error: 'No valid MP3 audio found on the page.' });
          return;
        }
        audioUrl = extracted[0].audioUrl;
        derivedName = extracted[0].name;
      } catch {
        res.status(502).json({ error: 'Failed to read MyInstants page.' });
        return;
      }
    }

    const finalName = (rawName || derivedName || deriveNameFromAudioUrl(audioUrl)).slice(0, 32);

    const info = db
      .prepare(
        'INSERT INTO soundboard (name, filename, mime_type, size_bytes, uploaded_by, source_url) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(finalName, '', 'audio/mpeg', 0, req.user!.id, audioUrl);

    const row = db
      .prepare(
        'SELECT id, name, size_bytes, uploaded_by, source_url, created_at FROM soundboard WHERE id = ?'
      )
      .get(Number(info.lastInsertRowid)) as unknown as {
      id: number;
      name: string;
      size_bytes: number;
      uploaded_by: number;
      source_url: string | null;
      created_at: string;
    };

    options?.onSoundboardChanged?.();
    res.status(201).json({
      sound: {
        id: row.id,
        name: row.name,
        sizeBytes: row.size_bytes,
        uploadedBy: row.uploaded_by,
        sourceUrl: row.source_url ?? null,
        createdAt: row.created_at,
      },
    });
  });

  router.post('/', (req: AuthedRequest, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const rawBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64.trim() : '';

    if (name.length < 1 || name.length > 32) {
      res.status(400).json({ error: 'Sound name must be 1–32 characters.' });
      return;
    }

    if (!rawBase64) {
      res.status(400).json({ error: 'Audio data is required.' });
      return;
    }

    const totalCount = (
      db.prepare('SELECT COUNT(*) as c FROM soundboard').get() as { c: number }
    ).c;
    if (totalCount >= MAX_TOTAL_SOUNDS) {
      res.status(400).json({ error: `At most ${MAX_TOTAL_SOUNDS} sounds can be added.` });
      return;
    }

    const diskCount = (
      db.prepare("SELECT COUNT(*) as c FROM soundboard WHERE filename != ''").get() as { c: number }
    ).c;
    if (diskCount >= MAX_DISK_SOUNDS) {
      res.status(400).json({ error: `At most ${MAX_DISK_SOUNDS} sound files can be uploaded.` });
      return;
    }

    // Strip optional data URL prefix (e.g. data:audio/mpeg;base64,...)
    const commaIdx = rawBase64.indexOf(',');
    const b64Clean =
      rawBase64.startsWith('data:') && commaIdx !== -1
        ? rawBase64.slice(commaIdx + 1)
        : rawBase64;

    if (!/^[A-Za-z0-9+/=\s]+$/.test(b64Clean)) {
      res.status(400).json({ error: 'Invalid base64 data.' });
      return;
    }

    const buffer = Buffer.from(b64Clean, 'base64');
    if (buffer.length === 0) {
      res.status(400).json({ error: 'Empty audio file.' });
      return;
    }

    if (buffer.length > MAX_SOUND_BYTES) {
      res.status(413).json({ error: 'Audio file must be at most 250 KB.' });
      return;
    }

    const detected = detectAudioMagic(buffer);
    if (!detected) {
      res.status(400).json({
        error: 'Invalid audio format. Only MP3, WAV, OGG, or WebM are supported.',
      });
      return;
    }

    const filename = `${crypto.randomUUID()}.${detected.ext}`;
    const fullPath = path.join(soundsDir, filename);
    fs.writeFileSync(fullPath, buffer);

    const info = db
      .prepare(
        'INSERT INTO soundboard (name, filename, mime_type, size_bytes, uploaded_by, source_url) VALUES (?, ?, ?, ?, ?, NULL)'
      )
      .run(name, filename, detected.mimeType, buffer.length, req.user!.id);

    const row = db
      .prepare(
        'SELECT id, name, size_bytes, uploaded_by, source_url, created_at FROM soundboard WHERE id = ?'
      )
      .get(Number(info.lastInsertRowid)) as unknown as {
      id: number;
      name: string;
      size_bytes: number;
      uploaded_by: number;
      source_url: string | null;
      created_at: string;
    };

    options?.onSoundboardChanged?.();
    res.status(201).json({
      sound: {
        id: row.id,
        name: row.name,
        sizeBytes: row.size_bytes,
        uploadedBy: row.uploaded_by,
        sourceUrl: row.source_url ?? null,
        createdAt: row.created_at,
      },
    });
  });

  router.get('/:id/audio', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid sound ID.' });
      return;
    }

    const row = db
      .prepare('SELECT filename, mime_type, source_url FROM soundboard WHERE id = ?')
      .get(id) as { filename: string; mime_type: string; source_url: string | null } | undefined;

    if (!row) {
      res.status(404).json({ error: 'Sound not found.' });
      return;
    }

    if (row.source_url) {
      const validUrl = parseMyInstantsAudioUrl(row.source_url);
      if (!validUrl) {
        res.status(400).json({ error: 'Invalid audio source.' });
        return;
      }
      try {
        await streamMyInstantsAudio(validUrl, res);
      } catch {
        if (!res.headersSent) {
          res.status(502).json({ error: 'Failed to fetch audio stream.' });
        }
      }
      return;
    }

    // Prevent path traversal strictly by using basename
    const safeFile = path.basename(row.filename);
    const fullPath = path.join(soundsDir, safeFile);
    if (!safeFile || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Audio file not found.' });
      return;
    }

    res.setHeader('Content-Type', row.mime_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=86400');

    const stream = fs.createReadStream(fullPath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).end();
      } else {
        res.end();
      }
    });
    stream.pipe(res);
  });

  router.delete('/:id', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid sound ID.' });
      return;
    }

    const row = db
      .prepare('SELECT id, filename, uploaded_by FROM soundboard WHERE id = ?')
      .get(id) as { id: number; filename: string; uploaded_by: number } | undefined;

    if (!row) {
      res.status(404).json({ error: 'Sound not found.' });
      return;
    }

    if (row.uploaded_by !== req.user!.id && !req.user!.isAdmin) {
      res.status(403).json({ error: 'You do not have permission to delete this sound.' });
      return;
    }

    db.prepare('DELETE FROM soundboard WHERE id = ?').run(id);
    if (row.filename && row.filename.trim().length > 0) {
      const fullPath = path.join(soundsDir, path.basename(row.filename));
      try {
        fs.unlinkSync(fullPath);
      } catch {
        // ignore ENOENT
      }
    }

    options?.onSoundboardChanged?.();
    res.json({ ok: true });
  });

  return router;
}
