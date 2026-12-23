import crypto from 'crypto';
import path from 'path';
import type { Request, Response, NextFunction } from 'express';
import type { RoleKey, PublicUser } from '../src/types';

// Password hashing using scrypt + random 16-byte salt
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

// In-memory session store (Bearer token held in JS/React memory on client)
interface SessionEntry {
  token: string;
  userId: number;
  roleKey: RoleKey;
  createdAt: number;
  lastActivityAt: number;
  expiresAt: number;
  ip: string;
}

const sessions = new Map<string, SessionEntry>();

export function createSession(userId: number, roleKey: RoleKey, timeoutMinutes: number, ip: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const ttlMs = Math.max(5, timeoutMinutes) * 60 * 1000;
  sessions.set(token, {
    token,
    userId,
    roleKey,
    createdAt: now,
    lastActivityAt: now,
    expiresAt: now + ttlMs,
    ip,
  });
  return token;
}

export function getSession(token: string, timeoutMinutes: number): SessionEntry | null {
  const entry = sessions.get(token);
  if (!entry) return null;
  const now = Date.now();
  if (now > entry.expiresAt) {
    sessions.delete(token);
    return null;
  }
  entry.lastActivityAt = now;
  entry.expiresAt = now + Math.max(5, timeoutMinutes) * 60 * 1000;
  return entry;
}

export function destroySession(token: string): void {
  sessions.delete(token);
}

export function destroyUserSessions(userId: number): void {
  for (const [key, entry] of sessions.entries()) {
    if (entry.userId === userId) {
      sessions.delete(key);
    }
  }
}

// Brute-force protection per username + IP
interface AttemptRecord {
  count: number;
  firstAt: number;
  lockedUntil: number;
}

const loginAttempts = new Map<string, AttemptRecord>();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const LOCK_MS = 10 * 60 * 1000;

export function checkBruteForce(key: string): { allowed: boolean; retryAfterSec: number } {
  const rec = loginAttempts.get(key);
  if (!rec) return { allowed: true, retryAfterSec: 0 };
  const now = Date.now();
  if (rec.lockedUntil > now) {
    return { allowed: false, retryAfterSec: Math.ceil((rec.lockedUntil - now) / 1000) };
  }
  if (now - rec.firstAt > WINDOW_MS) {
    loginAttempts.delete(key);
    return { allowed: true, retryAfterSec: 0 };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordFailedLogin(key: string): number {
  const now = Date.now();
  const rec = loginAttempts.get(key);
  if (!rec || now - rec.firstAt > WINDOW_MS) {
    loginAttempts.set(key, { count: 1, firstAt: now, lockedUntil: 0 });
    return MAX_ATTEMPTS - 1;
  }
  rec.count += 1;
  if (rec.count >= MAX_ATTEMPTS) {
    rec.lockedUntil = now + LOCK_MS;
    return 0;
  }
  return MAX_ATTEMPTS - rec.count;
}

export function clearFailedLogin(key: string): void {
  loginAttempts.delete(key);
}

// Safe filesystem path confinement
export function safeResolveInside(baseDir: string, unsafeFilename: string): string | null {
  const cleanName = path.basename(unsafeFilename);
  if (!cleanName || cleanName === '.' || cleanName === '..' || cleanName.includes('\0')) {
    return null;
  }
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, cleanName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

// Allowed file extensions & MIME validation
export const ALLOWED_IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);
export const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const ALLOWED_DOC_EXT = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.doc', '.docx']);
export const ALLOWED_EXCEL_EXT = new Set(['.xlsx', '.xls', '.csv']);
export const ALLOWED_BACKUP_EXT = new Set(['.sql', '.zip', '.json']);

export function sanitizeText(value: unknown, maxLen = 500): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\0/g, '').trim().slice(0, maxLen);
}

export function isValidSafeUrl(value: string): boolean {
  if (!value) return true;
  if (value.startsWith('/uploads/') || value.startsWith('/src/assets/images/')) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

// Request origin verification helper for state-changing requests
export function verifyRequestOrigin(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const customHeader = req.headers['x-requested-with'];
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
  if (customHeader === 'BukuIndukDigital') {
    next();
    return;
  }
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through
    }
  }
  // Allow Authorization Bearer token requests (not ambient cookie CSRF)
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    next();
    return;
  }
  // Allow initial login/setup JSON requests from same host/no-origin local clients
  if (!origin) {
    next();
    return;
  }
  res.status(403).json({ error: 'Permintaan lintas domain tidak diizinkan.' });
}

export interface AuthedRequest extends Request {
  user?: PublicUser;
  sessionToken?: string;
}

export function hasPermission(role: RoleKey, allowed: RoleKey[]): boolean {
  return allowed.includes(role);
}
