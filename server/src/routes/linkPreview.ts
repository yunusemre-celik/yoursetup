import dns from 'node:dns/promises';
import net from 'node:net';
import { Router } from 'express';
import type { AppConfig } from '../config.js';
import type { AppDb } from '../db.js';
import { createRequireAuth } from '../auth.js';

export interface LinkPreviewData {
  url: string;
  title: string;
  description: string;
  siteName: string;
}

const MAX_CACHE_SIZE = 100;
const MAX_READ_BYTES = 51_200; // 50 KB
const FETCH_TIMEOUT_MS = 3_000;

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a >= 224) return true; // multicast & reserved (224.0.0.0/4, 240.0.0.0/4)
  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 4) {
    return isPrivateIpv4(ip);
  }
  if (version === 6) {
    // Strip zone index if present
    const clean = ip.split('%')[0];
    if (clean === '::' || clean === '::1') return true;

    // IPv4-mapped IPv6 (::ffff:a.b.c.d or ::ffff:xxxx:xxxx)
    if (clean.startsWith('::ffff:')) {
      const suffix = clean.slice('::ffff:'.length);
      if (net.isIPv4(suffix)) {
        return isPrivateIpv4(suffix);
      }
      const hexParts = suffix.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isPrivateIpv4(v4);
        }
      }
      return true;
    }

    // Expand leading group to check fc00::/7 (ULA), fe80::/10 (link-local), ff00::/8 (multicast)
    const firstGroup = clean.split(':')[0];
    if (firstGroup) {
      const val = parseInt(firstGroup, 16);
      if (!Number.isNaN(val)) {
        if ((val & 0xfe00) === 0xfc00) return true; // fc00::/7
        if ((val & 0xffc0) === 0xfe80) return true; // fe80::/10
        if ((val & 0xff00) === 0xff00) return true; // ff00::/8
      }
    }
    return false;
  }
  // Unparseable IP -> reject
  return true;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaContent(html: string, key: string): string {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`,
    'i'
  );
  const m1 = html.match(re1);
  if (m1?.[1]) return decodeHtmlEntities(m1[1]);

  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
    'i'
  );
  const m2 = html.match(re2);
  if (m2?.[1]) return decodeHtmlEntities(m2[1]);
  return '';
}

function extractTitle(html: string): string {
  const og = extractMetaContent(html, 'og:title');
  if (og) return og.slice(0, 160);
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (m?.[1]) return decodeHtmlEntities(m[1]).slice(0, 160);
  return '';
}

async function validateUrlSsrf(rawUrl: string): Promise<URL | null> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.localhost')) {
    return null;
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) return null;
    return parsed;
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (records.length === 0) return null;
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return null;
      }
    }
  } catch {
    return null;
  }

  return parsed;
}

async function readUpTo(res: globalThis.Response, maxBytes: number): Promise<string> {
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

export function createLinkPreviewRouter(db: AppDb, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db, config);
  const cache = new Map<string, LinkPreviewData>();

  function getCached(key: string): LinkPreviewData | undefined {
    const hit = cache.get(key);
    if (!hit) return undefined;
    // Refresh LRU order
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }

  function setCached(key: string, value: LinkPreviewData): void {
    if (cache.has(key)) {
      cache.delete(key);
    } else if (cache.size >= MAX_CACHE_SIZE) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) {
        cache.delete(oldestKey);
      }
    }
    cache.set(key, value);
  }

  router.use(requireAuth);

  router.get('/', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).json({ error: 'Invalid URL.' });
      return;
    }

    const parsed = await validateUrlSsrf(rawUrl);
    if (!parsed) {
      res.status(400).json({ error: 'This URL is not allowed for previews.' });
      return;
    }

    const normalizedUrl = parsed.toString();
    const cached = getCached(normalizedUrl);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const response = await fetch(normalizedUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          'User-Agent': 'YourSetupBot/1.0',
          Accept: 'text/html,application/xhtml+xml',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        // Do not blindly follow redirects to avoid SSRF redirect bypass
        const fallback: LinkPreviewData = {
          url: normalizedUrl,
          title: parsed.hostname,
          description: '',
          siteName: parsed.hostname,
        };
        setCached(normalizedUrl, fallback);
        res.json(fallback);
        return;
      }

      if (!response.ok) {
        res.status(502).json({ error: 'Failed to fetch page.' });
        return;
      }

      const html = await readUpTo(response, MAX_READ_BYTES);
      const title = extractTitle(html) || parsed.hostname;
      const description = (
        extractMetaContent(html, 'og:description') ||
        extractMetaContent(html, 'description')
      ).slice(0, 300);
      const siteName = (
        extractMetaContent(html, 'og:site_name') || parsed.hostname
      ).slice(0, 80);

      const preview: LinkPreviewData = {
        url: normalizedUrl,
        title,
        description,
        siteName,
      };
      setCached(normalizedUrl, preview);
      res.json(preview);
    } catch {
      res.status(502).json({ error: 'Failed to fetch link preview.' });
    }
  });

  return router;
}
