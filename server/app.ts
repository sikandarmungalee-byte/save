import crypto from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import { getDatabase, saveDatabase } from './db.js';
import type {
  User,
  CompanySettings,
  Customer,
  Product,
  Invoice,
  DeliveryNote,
  Quotation,
  Payment,
  Lead,
  CommunicationLog,
  ERPDatabase,
  AttendanceRecord,
  StaffMember,
} from '../src/types/erp.js';
import { checkMerchantPortalAccess, normalizeMerchantSettings } from '../src/utils/merchantRules.js';
import {
  getSouthAfricaTimestamp,
  getCurrentSouthAfricaMonth,
  findStaffByEmployeeId,
  splitRegularAndOvertime,
  formatDurationHM,
  buildMonthlyAttendanceReport,
} from '../src/utils/southAfricaTime.js';
import {
  getPublicVapidConfig,
  validatePushSubscription,
  ensurePushStoreSynced,
  registerPushDevice,
  unregisterPushDevice,
  resubscribePushEndpoint,
  getPushStatusForUser,
  updateUserPushPreferences,
  dispatchRealWebPush,
  type PushAudience,
  type PushEventType,
} from './pushService.js';
import {
  generateTotpSecret,
  formatManualSecretKey,
  buildOtpAuthUri,
  verifyTotpCode,
  generateBackupCodes,
  verifyBackupCode,
} from './totp.js';
import {
  hashPassword,
  verifyPassword,
  generateTempPassword,
  timingSafeEqualString,
} from './password.js';

const app = express();
app.disable('x-powered-by');

function sanitizeUserForApi(user: User) {
  const { password: _pw, totpSecret: _secret, totpBackupCodeHashes: _hashes, ...safe } = user;
  return {
    ...safe,
    totpEnabled: Boolean(user.totpEnabled && user.totpSecret),
    totpEnrolledAt: user.totpEnrolledAt,
  };
}

// Strip prototype-pollution keys before merging untrusted JSON payloads into records
function stripDangerousKeys<T>(input: T): T {
  if (!input || typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.map((item) => stripDangerousKeys(item)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    clean[key] = stripDangerousKeys(value);
  }
  return clean as T;
}

// Signed HMAC-SHA256 session tokens (secret from env or ephemeral CSPRNG fallback)
const SESSION_SECRET = (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const TOKEN_PREFIX = 'sav_tok';

interface SessionPayload {
  uid: string;
  role: User['role'];
  email: string;
  customerId?: string;
  iat: number;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  session?: SessionPayload;
}

function issueSessionToken(user: User): string {
  const nowSec = Math.floor(Date.now() / 1000);
  // Shorter lifetime for admins (2 hours) vs merchants (7 days)
  const ttlSec = user.role === 'merchant' ? 7 * 24 * 60 * 60 : 2 * 60 * 60;
  const payload: SessionPayload = {
    uid: user.id,
    role: user.role,
    email: user.email,
    customerId: user.customerId || undefined,
    iat: nowSec,
    exp: nowSec + ttlSec,
  };
  const bodyB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(bodyB64)
    .digest('base64url');
  return `${TOKEN_PREFIX}.${bodyB64}.${sigB64}`;
}

function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX) return null;
  const [, bodyB64, sigB64] = parts;
  if (!bodyB64 || !sigB64) return null;
  try {
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(bodyB64)
      .digest('base64url');
    if (!timingSafeEqualString(sigB64, expectedSig)) return null;
    const payload = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload?.uid || !payload?.role || !payload?.exp) return null;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function getOptionalSession(req: Request): SessionPayload | null {
  return verifySessionToken(extractBearerToken(req));
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const session = getOptionalSession(req);
  if (!session) {
    return res.status(401).json({ error: 'Authentication required. Please sign in again.' });
  }
  req.session = session;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const session = getOptionalSession(req);
  if (!session) {
    return res.status(401).json({ error: 'Authentication required. Please sign in again.' });
  }
  if (session.role === 'merchant') {
    return res.status(403).json({ error: 'Administrator access required.' });
  }
  req.session = session;
  next();
}

// Lightweight in-memory sliding-window rate limiter (zero extra dependencies)
const rateLimitBuckets = new Map<string, number[]>();
const MAX_RATE_BUCKETS = 5000;

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket?.remoteAddress || req.ip || 'unknown').slice(0, 64);
}

function createRateLimiter(bucketName: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = `${bucketName}:${getClientIp(req)}`;
    if (rateLimitBuckets.size > MAX_RATE_BUCKETS) {
      for (const [k, timestamps] of rateLimitBuckets.entries()) {
        const alive = timestamps.filter((t) => now - t < windowMs);
        if (alive.length === 0) rateLimitBuckets.delete(k);
        else rateLimitBuckets.set(k, alive);
      }
      if (rateLimitBuckets.size > MAX_RATE_BUCKETS) {
        const oldestKey = rateLimitBuckets.keys().next().value;
        if (oldestKey) rateLimitBuckets.delete(oldestKey);
      }
    }
    const recent = (rateLimitBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (recent.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
    }
    recent.push(now);
    rateLimitBuckets.set(key, recent);
    next();
  };
}

const loginRateLimit = createRateLimiter('auth_login', 15, 15 * 60 * 1000);
const initAdminRateLimit = createRateLimiter('auth_init_admin', 5, 60 * 60 * 1000);
const totpSetupRateLimit = createRateLimiter('auth_totp_setup', 15, 15 * 60 * 1000);
const totpVerifyRateLimit = createRateLimiter('auth_totp_verify', 20, 15 * 60 * 1000);
const totpBackupRateLimit = createRateLimiter('auth_totp_backup', 10, 15 * 60 * 1000);
const pinVerifyRateLimit = createRateLimiter('company_verify_pin', 10, 15 * 60 * 1000);
const dbRestoreRateLimit = createRateLimiter('db_restore', 5, 15 * 60 * 1000);
const dbPurgeRateLimit = createRateLimiter('db_purge', 3, 60 * 60 * 1000);
const pushDispatchRateLimit = createRateLimiter('push_dispatch', 60, 5 * 60 * 1000);
const pushTestRateLimit = createRateLimiter('push_test', 10, 5 * 60 * 1000);

const isProductionRuntime = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');

// Security headers (Report-Only CSP first so legitimate resources are never blocked)
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(self), microphone=(), geolocation=(), publickey-credentials-get=(self), publickey-credentials-create=(self)'
  );
  if (isProductionRuntime) {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  const frameAncestors = isProductionRuntime ? "; frame-ancestors 'self'" : '';
  res.setHeader(
    'Content-Security-Policy-Report-Only',
    "default-src 'self'; base-uri 'self'; object-src 'none'; form-action 'self'" +
      frameAncestors +
      "; script-src 'self' 'unsafe-inline' https://www.gstatic.com https://cdn.tailwindcss.com" +
      "; script-src-attr 'unsafe-inline'" +
      "; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com" +
      "; font-src 'self' data: https://fonts.gstatic.com" +
      "; img-src 'self' data: blob: https:" +
      "; connect-src 'self' https://*.googleapis.com https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://fcm.googleapis.com https://fcmregistrations.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebaseapp.com https://www.gstatic.com https://savoure.co.za https://*.savoure.co.za https://rotibros.co.za https://*.rotibros.co.za" +
      "; worker-src 'self' blob:; manifest-src 'self'"
  );
  next();
});

// Explicit CORS allowlist for Savouré, Roti Bros, Vercel, and preview domains (no wildcard *)
function isAllowedCorsOrigin(origin: string): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const hostname = parsed.hostname.toLowerCase();
    const protocol = parsed.protocol.toLowerCase();
    if (process.env.APP_URL) {
      try {
        if (new URL(process.env.APP_URL).origin === parsed.origin) return true;
      } catch {}
    }
    if (protocol === 'https:') {
      if (
        hostname === 'savoure.co.za' ||
        hostname.endsWith('.savoure.co.za') ||
        hostname === 'rotibros.co.za' ||
        hostname.endsWith('.rotibros.co.za') ||
        hostname.endsWith('.vercel.app') ||
        hostname.endsWith('.run.app')
      ) {
        return true;
      }
    }
    if (
      !isProductionRuntime &&
      (protocol === 'http:' || protocol === 'https:') &&
      (hostname === 'localhost' || hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

app.use((req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && isAllowedCorsOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// Never cache Service Worker or Web App Manifest so installed iPhone/Android PWAs always pull updates immediately
app.use((req: Request, res: Response, next) => {
  if (req.path === '/sw.js' || req.path === '/manifest.json') {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  next();
});

// Route-aware body limits: 64kb for auth/PIN, 50mb strictly for backup restore/sync, 2mb default
const authJsonParser = express.json({ limit: '64kb' });
const standardJsonParser = express.json({ limit: '2mb' });
const largeJsonParser = express.json({ limit: '50mb' });
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.path === '/api/sync' || req.path === '/api/database/restore') {
    return largeJsonParser(req, res, next);
  }
  if (req.path.startsWith('/api/auth/') || req.path === '/api/company/verify-pin') {
    return authJsonParser(req, res, next);
  }
  return standardJsonParser(req, res, next);
});
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Helper to generate sequential IDs e.g. INV-2026-0004
function generateSequentialCode(prefix: string, count: number): string {
  const year = new Date().getFullYear();
  const seq = String(count + 1).padStart(4, '0');
  return `${prefix}-${year}-${seq}`;
}

// ----------------------------------------------------
// Authentication & User Management Routes
// ----------------------------------------------------
app.post('/api/auth/register-initial-admin', initAdminRateLimit, (req: Request, res: Response) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required.' });
  }

  const db = getDatabase();
  // Lock initial-admin bootstrap once any super_admin exists
  if (db.users.some((u) => u.role === 'super_admin')) {
    return res.status(403).json({ error: 'Initial administrator has already been configured.' });
  }
  const existing = db.users.find((u) => u.email.toLowerCase() === String(email).toLowerCase().trim());
  if (existing) {
    return res.status(400).json({ error: 'An account with this email already exists.' });
  }

  const superAdmin: User = {
    id: 'usr_' + Date.now(),
    name: String(name).trim(),
    email: String(email).trim().toLowerCase(),
    password: hashPassword(String(password)),
    role: 'super_admin',
    permissions: {
      manageUsers: true,
      invoices: true,
      deliveryNotes: true,
      quotations: true,
      payments: true,
      customers: true,
      catalog: true,
      reports: true,
      crmLeads: true,
      databaseExplorer: true,
      companySettings: true,
    },
    status: 'active',
    createdAt: new Date().toISOString(),
    lastLogin: new Date().toISOString(),
  };

  db.users.push(superAdmin);
  saveDatabase(db);

  return res.status(201).json({
    success: true,
    user: sanitizeUserForApi(superAdmin),
    token: issueSessionToken(superAdmin),
  });
});

app.post('/api/auth/totp/setup', totpSetupRateLimit, (req: Request, res: Response) => {
  const accountName = String(req.body?.accountName || 'admin@savoure.co.za').trim().slice(0, 120);
  const issuer = String(req.body?.issuer || 'Savoure Admin ERP').trim().slice(0, 80);

  const secret = generateTotpSecret(20);
  const formattedSecret = formatManualSecretKey(secret);
  const otpauthUri = buildOtpAuthUri({ secret, accountName, issuer });
  const { plainCodes, hashes } = generateBackupCodes(8);

  return res.json({
    secret,
    formattedSecret,
    otpauthUri,
    backupCodes: plainCodes,
    backupCodeHashes: hashes,
  });
});

app.post('/api/auth/totp/verify', totpVerifyRateLimit, (req: Request, res: Response) => {
  const secret = String(req.body?.secret || '').trim();
  const code = String(req.body?.code || '').trim();
  if (!secret || !code) {
    return res.status(400).json({ valid: false, error: 'Secret and 6-digit code are required.' });
  }
  const valid = verifyTotpCode(secret, code, 1);
  return res.json({ valid });
});

app.post('/api/auth/totp/verify-backup', totpBackupRateLimit, (req: Request, res: Response) => {
  const code = String(req.body?.code || '').trim();
  const hashes = Array.isArray(req.body?.hashes)
    ? req.body.hashes.filter((h: unknown): h is string => typeof h === 'string')
    : [];
  if (!code || hashes.length === 0) {
    return res.json({ valid: false, matchedIndex: -1 });
  }
  const matchedIndex = verifyBackupCode(code, hashes);
  return res.json({ valid: matchedIndex >= 0, matchedIndex });
});

app.post('/api/auth/login', loginRateLimit, (req: Request, res: Response) => {
  const { email, password, portal, totpCode, backupCode } = req.body;
  const db = getDatabase();
  const cleanEmail = (email || '').toLowerCase().trim();
  const cleanPassword = (password || '').trim();
  const requestedPortal = portal === 'admin' || portal === 'merchant' ? portal : undefined;

  const user = db.users.find(
    (u) =>
      u.email.toLowerCase() === cleanEmail ||
      (u.username && u.username.toLowerCase() === cleanEmail) ||
      (cleanEmail === 'admin' && u.email.toLowerCase() === 'admin@savoure.co.za')
  );

  if (!db.loginLogs) {
    db.loginLogs = [];
  }

  if (!user) {
    // Record failed login attempt
    db.loginLogs.unshift({
      id: 'log_' + Date.now(),
      userId: 'unknown',
      userName: cleanEmail || 'Unknown User',
      userEmail: cleanEmail,
      action: 'LOGIN',
      status: 'FAILED',
      timestamp: new Date().toISOString(),
      device: req.headers['user-agent'] || 'Web Browser',
      details: 'Failed login: User account not found',
    });
    saveDatabase(db);
    return res.status(401).json({ error: 'Invalid user credentials. Please check your username/email or contact your administrator.' });
  }

  if (user.status === 'inactive') {
    db.loginLogs.unshift({
      id: 'log_' + Date.now(),
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      action: 'LOGIN',
      status: 'FAILED',
      timestamp: new Date().toISOString(),
      device: req.headers['user-agent'] || 'Web Browser',
      details: 'Login blocked: Account is inactive/suspended',
    });
    saveDatabase(db);
    return res.status(403).json({ error: 'This user account has been disabled by an administrator.' });
  }

  // Validate password (supports scrypt$, pbkdf2$, and seamless upgrade of legacy plaintext)
  let needsPasswordUpgrade = false;
  if (user.password) {
    const check = verifyPassword(user.password, cleanPassword);
    if (!check.valid) {
      db.loginLogs.unshift({
        id: 'log_' + Date.now(),
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        action: 'LOGIN',
        status: 'FAILED',
        timestamp: new Date().toISOString(),
        device: req.headers['user-agent'] || 'Web Browser',
        details: 'Failed login: Incorrect password provided',
      });
      saveDatabase(db);
      return res.status(401).json({ error: 'Incorrect password. Please verify your password and try again.' });
    }
    needsPasswordUpgrade = check.needsUpgrade;
  }

  // Strictly prevent Merchant accounts from signing into the Admin ERP
  if (requestedPortal === 'admin' && user.role === 'merchant') {
    db.loginLogs.unshift({
      id: 'log_' + Date.now(),
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      action: 'LOGIN',
      status: 'FAILED',
      timestamp: new Date().toISOString(),
      device: req.headers['user-agent'] || 'Web Browser',
      details: 'Login blocked: Merchant account attempted Admin ERP sign-in',
    });
    saveDatabase(db);
    return res.status(403).json({
      error: 'Merchant accounts cannot sign in to the Admin ERP. Please use the Merchant Portal login.',
    });
  }

  // Portal access is always open 24/7 for merchants (ordering window only governs order submissions)

  // Enforce Google Authenticator (2FA) on Admin/internal staff accounts when enabled
  if (user.role !== 'merchant' && user.totpEnabled && user.totpSecret) {
    const cleanTotp = String(totpCode || '').trim();
    const cleanBackup = String(backupCode || '').trim();

    if (!cleanTotp && !cleanBackup) {
      return res.status(401).json({
        success: false,
        requiresTwoFactor: true,
        error: 'Enter the 6-digit code from Google Authenticator to finish signing in.',
      });
    }

    let verified = false;
    if (cleanTotp) {
      verified = verifyTotpCode(user.totpSecret, cleanTotp, 1);
    } else if (cleanBackup && Array.isArray(user.totpBackupCodeHashes)) {
      const idx = verifyBackupCode(cleanBackup, user.totpBackupCodeHashes);
      if (idx >= 0) {
        verified = true;
        user.totpBackupCodeHashes = user.totpBackupCodeHashes.filter((_, i) => i !== idx);
      }
    }

    if (!verified) {
      db.loginLogs.unshift({
        id: 'log_' + Date.now(),
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        action: 'TOTP_FAILED',
        status: 'FAILED',
        timestamp: new Date().toISOString(),
        device: req.headers['user-agent'] || 'Web Browser',
        details: 'Failed 2-step verification: Invalid authenticator or recovery code',
      });
      saveDatabase(db);
      return res.status(401).json({
        success: false,
        requiresTwoFactor: true,
        error: 'Invalid or expired 6-digit authenticator code. Please try again.',
      });
    }
  }

  // Automatically upgrade legacy plaintext/client-hashed passwords to salted scrypt$ on successful login
  if (needsPasswordUpgrade && cleanPassword) {
    user.password = hashPassword(cleanPassword);
  }

  // Update last login
  user.lastLogin = new Date().toISOString();
  db.loginLogs.unshift({
    id: 'log_' + Date.now(),
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    action: 'LOGIN',
    status: 'SUCCESS',
    timestamp: new Date().toISOString(),
    device: req.headers['user-agent'] || 'Web Browser',
    details: 'User authenticated successfully',
  });
  saveDatabase(db);

  const safeUser = sanitizeUserForApi(user);
  const normalizedSafeUser =
    safeUser.role === 'merchant'
      ? {
          ...safeUser,
          merchantAccessLevel: safeUser.merchantAccessLevel === 'staff' ? 'staff' : 'ceo',
        }
      : safeUser;
  return res.json({ success: true, user: normalizedSafeUser, token: issueSessionToken(user) });
});

app.get('/api/users', requireAdmin, (_req: Request, res: Response) => {
  const db = getDatabase();
  const safeUsers = db.users.map((u) => sanitizeUserForApi(u));
  res.json(safeUsers);
});

app.post('/api/users', requireAdmin, (req: Request, res: Response) => {
  const {
    name,
    email,
    username,
    password,
    role,
    merchantAccessLevel,
    linkedCeoUserId,
    permissions,
    status,
    branch,
    merchantStoreName,
    merchantPhone,
    customerId,
    customerName,
    bypassLoginHours,
    allowedLoginStart,
    allowedLoginEnd,
    customMoqUnits,
    customMinOrderValue,
  } = req.body;
  if (!name || !email) {
    return res.status(400).json({ error: 'Name and email are required.' });
  }

  const db = getDatabase();
  const existing = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase().trim());
  if (existing) {
    return res.status(400).json({ error: 'User with this email already exists.' });
  }

  const validatedMerchantLevel: 'ceo' | 'staff' | undefined =
    role === 'merchant'
      ? merchantAccessLevel === 'staff'
        ? 'staff'
        : 'ceo'
      : undefined;

  const defaultPerms = role === 'super_admin' ? {
    manageUsers: true,
    invoices: true,
    deliveryNotes: true,
    quotations: true,
    payments: true,
    customers: true,
    catalog: true,
    stock: true,
    payroll: true,
    accounting: true,
    merchants: true,
    merchantControls: true,
    reports: true,
    crmLeads: true,
    databaseExplorer: true,
    companySettings: true,
  } : role === 'merchant' ? {
    manageUsers: false,
    invoices: validatedMerchantLevel !== 'staff',
    deliveryNotes: false,
    quotations: false,
    payments: false,
    customers: false,
    catalog: true,
    stock: false,
    payroll: false,
    accounting: false,
    merchants: false,
    merchantControls: false,
    reports: false,
    crmLeads: false,
    databaseExplorer: false,
    companySettings: false,
  } : {
    manageUsers: false,
    invoices: true,
    deliveryNotes: true,
    quotations: true,
    payments: true,
    customers: true,
    catalog: true,
    reports: false,
    crmLeads: false,
    databaseExplorer: false,
    companySettings: false,
  };

  const providedPassword = typeof password === 'string' ? password.trim() : '';
  const generatedTempPassword = providedPassword ? undefined : generateTempPassword();
  const newUser: User = {
    id: 'usr_' + Date.now(),
    name,
    email: email.trim().toLowerCase(),
    username: username ? username.trim().toLowerCase() : undefined,
    password: hashPassword(providedPassword || generatedTempPassword!),
    role: role || 'sales',
    merchantAccessLevel: validatedMerchantLevel,
    linkedCeoUserId: role === 'merchant' && validatedMerchantLevel === 'staff' && typeof linkedCeoUserId === 'string' && linkedCeoUserId.trim()
      ? linkedCeoUserId.trim()
      : undefined,
    permissions: permissions || defaultPerms,
    status: status || 'active',
    branch: branch || undefined,
    merchantStoreName: merchantStoreName || undefined,
    merchantPhone: merchantPhone || undefined,
    customerId: customerId || undefined,
    customerName: customerName || undefined,
    bypassLoginHours: bypassLoginHours !== undefined ? Boolean(bypassLoginHours) : undefined,
    allowedLoginStart: allowedLoginStart || undefined,
    allowedLoginEnd: allowedLoginEnd || undefined,
    customMoqUnits: customMoqUnits !== undefined ? Number(customMoqUnits) : undefined,
    customMinOrderValue: customMinOrderValue !== undefined ? Number(customMinOrderValue) : undefined,
    createdAt: new Date().toISOString(),
  };

  db.users.push(newUser);
  saveDatabase(db);

  const safeUser = sanitizeUserForApi(newUser);
  res.status(201).json(
    generatedTempPassword ? { ...safeUser, temporaryPassword: generatedTempPassword } : safeUser
  );
});

app.put('/api/users/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const index = db.users.findIndex((u) => u.id === id);

  if (index === -1) {
    return res.status(404).json({ error: 'User not found.' });
  }

  const current = db.users[index];
  const {
    name,
    email,
    username,
    password,
    role,
    merchantAccessLevel,
    linkedCeoUserId,
    permissions,
    status,
    branch,
    merchantStoreName,
    merchantPhone,
    customerId,
    customerName,
    bypassLoginHours,
    allowedLoginStart,
    allowedLoginEnd,
    customMoqUnits,
    customMinOrderValue,
  } = req.body;

  const effectiveRole = role !== undefined ? role : current.role;
  const effectiveMerchantAccessLevel: 'ceo' | 'staff' | undefined =
    effectiveRole === 'merchant'
      ? merchantAccessLevel !== undefined
        ? merchantAccessLevel === 'staff'
          ? 'staff'
          : 'ceo'
        : current.merchantAccessLevel || 'ceo'
      : undefined;

  db.users[index] = {
    ...current,
    name: name !== undefined ? name : current.name,
    email: email !== undefined ? email.trim().toLowerCase() : current.email,
    username: username !== undefined ? (username ? username.trim().toLowerCase() : undefined) : current.username,
    password: password ? hashPassword(String(password)) : current.password,
    role: effectiveRole,
    merchantAccessLevel: effectiveMerchantAccessLevel,
    linkedCeoUserId:
      effectiveRole === 'merchant' && effectiveMerchantAccessLevel === 'staff'
        ? linkedCeoUserId !== undefined
          ? (typeof linkedCeoUserId === 'string' && linkedCeoUserId.trim() ? linkedCeoUserId.trim() : undefined)
          : current.linkedCeoUserId
        : undefined,
    permissions: permissions !== undefined ? permissions : current.permissions,
    status: status !== undefined ? status : current.status,
    branch: branch !== undefined ? branch : current.branch,
    merchantStoreName: merchantStoreName !== undefined ? merchantStoreName : current.merchantStoreName,
    merchantPhone: merchantPhone !== undefined ? merchantPhone : current.merchantPhone,
    customerId: customerId !== undefined ? customerId : current.customerId,
    customerName: customerName !== undefined ? customerName : current.customerName,
    bypassLoginHours: bypassLoginHours !== undefined ? Boolean(bypassLoginHours) : current.bypassLoginHours,
    allowedLoginStart: allowedLoginStart !== undefined ? allowedLoginStart : current.allowedLoginStart,
    allowedLoginEnd: allowedLoginEnd !== undefined ? allowedLoginEnd : current.allowedLoginEnd,
    customMoqUnits: customMoqUnits !== undefined ? Number(customMoqUnits) : current.customMoqUnits,
    customMinOrderValue: customMinOrderValue !== undefined ? Number(customMinOrderValue) : current.customMinOrderValue,
  };

  saveDatabase(db);
  const safeUser = sanitizeUserForApi(db.users[index]);
  res.json(safeUser);
});

app.delete('/api/users/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: 'User not found.' });
  }

  if (user.role === 'super_admin' && db.users.filter((u) => u.role === 'super_admin').length <= 1) {
    return res.status(400).json({ error: 'Cannot delete the sole Super Admin account.' });
  }

  db.users = db.users.filter((u) => u.id !== id);
  saveDatabase(db);
  res.json({ success: true, message: 'User deleted.' });
});

// ----------------------------------------------------
// Company Settings & Banking Routes
// ----------------------------------------------------
app.get('/api/company', (req: Request, res: Response) => {
  const db = getDatabase();
  const session = getOptionalSession(req);
  if (session && session.role !== 'merchant') {
    return res.json(db.company);
  }
  const { pinCode: _pin, ...publicCompany } = db.company;
  return res.json(publicCompany);
});

app.put('/api/company', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  db.company = { ...db.company, ...stripDangerousKeys(req.body) };
  saveDatabase(db);
  res.json(db.company);
});

app.post('/api/company/verify-pin', requireAdmin, pinVerifyRateLimit, (req: Request, res: Response) => {
  const rawPin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : String(req.body?.pin ?? '').trim();
  const db = getDatabase();
  const configuredPin = typeof db.company.pinCode === 'string' ? db.company.pinCode.trim() : '';
  if (!configuredPin) {
    return res.status(400).json({
      verified: false,
      error: 'No security PIN is configured yet. Please set one in Company Settings.',
    });
  }
  if (timingSafeEqualString(configuredPin, rawPin)) {
    return res.json({ verified: true });
  }
  return res.status(401).json({ verified: false, error: 'Incorrect security PIN.' });
});

// ----------------------------------------------------
// Merchant Access Window & MOQ Rules
// ----------------------------------------------------
app.get('/api/merchant-settings', (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json(normalizeMerchantSettings(db.merchantSettings));
});

app.put('/api/merchant-settings', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  const safeBody = stripDangerousKeys(req.body);
  db.merchantSettings = {
    ...normalizeMerchantSettings(db.merchantSettings),
    ...normalizeMerchantSettings({ ...db.merchantSettings, ...safeBody }),
    updatedAt: new Date().toISOString(),
  };
  saveDatabase(db);
  res.json(db.merchantSettings);
});

// ----------------------------------------------------
// Customer & Multi-Branch Directory
// ----------------------------------------------------
app.get('/api/customers', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDatabase();
  if (req.session?.role === 'merchant') {
    const cid = req.session.customerId;
    return res.json(cid ? db.customers.filter((c) => c.id === cid) : []);
  }
  res.json(db.customers);
});

app.post('/api/customers', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  const newCust: Customer = {
    id: 'cust_' + Date.now(),
    registeredName: req.body.registeredName,
    tradingName: req.body.tradingName || req.body.registeredName,
    accountCode: req.body.accountCode || `ACC-${String(db.customers.length + 1).padStart(3, '0')}`,
    registrationNumber: req.body.registrationNumber || '',
    vatNumber: req.body.vatNumber || '',
    primaryEmail: req.body.primaryEmail || '',
    primaryPhone: req.body.primaryPhone || '',
    primaryContact: req.body.primaryContact || '',
    creditLimit: Number(req.body.creditLimit) || 50000,
    paymentTermsDays: Number(req.body.paymentTermsDays) || 30,
    branches: req.body.branches || [],
    documents: req.body.documents || [],
    notes: req.body.notes || '',
    createdAt: new Date().toISOString(),
  };

  db.customers.unshift(newCust);
  saveDatabase(db);
  res.status(201).json(newCust);
});

app.put('/api/customers/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const index = db.customers.findIndex((c) => c.id === id);
  if (index === -1) return res.status(404).json({ error: 'Customer not found.' });

  db.customers[index] = { ...db.customers[index], ...stripDangerousKeys(req.body) };
  saveDatabase(db);
  res.json(db.customers[index]);
});

app.delete('/api/customers/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  db.customers = db.customers.filter((c) => c.id !== id);
  saveDatabase(db);
  res.json({ success: true });
});

// ----------------------------------------------------
// Products / Catalog Routes
// ----------------------------------------------------
app.get('/api/products', (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json(db.products);
});

app.get('/api/categories', (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json(db.categories || []);
});

app.post('/api/categories', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  const name = (req.body.name || '').trim();
  if (!name) {
    return res.status(400).json({ error: 'Category name is required.' });
  }
  db.categories = db.categories || [];
  if (db.categories.some((c) => c.toLowerCase() === name.toLowerCase())) {
    return res.status(400).json({ error: 'Category already exists.' });
  }
  db.categories.push(name);
  saveDatabase(db);
  res.status(201).json(db.categories);
});

app.delete('/api/categories', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  const name = (req.body.name || '').trim();
  if (!name) {
    return res.status(400).json({ error: 'Category name is required.' });
  }
  db.categories = (db.categories || []).filter((c) => c.toLowerCase() !== name.toLowerCase());
  saveDatabase(db);
  res.json(db.categories);
});

app.post('/api/products', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  const category = (req.body.category || '').trim() || (db.categories && db.categories[0]) || 'General';

  // Automatically remember newly created category if not in categories list
  if (category && db.categories && !db.categories.some((c) => c.toLowerCase() === category.toLowerCase())) {
    db.categories.push(category);
  }

  const newProduct: Product = {
    id: 'prod_' + Date.now(),
    sku: req.body.sku || `SKU-${String(db.products.length + 1).padStart(3, '0')}`,
    name: req.body.name,
    category,
    packSize: req.body.packSize || 'Single / Each',
    physicalSize: req.body.physicalSize || 'Standard',
    unitPrice: Number(req.body.unitPrice) || 0,
    costPrice: Number(req.body.costPrice) || 0,
    vatApplicable: req.body.vatApplicable !== undefined ? req.body.vatApplicable : true,
    stockOnHand: Number(req.body.stockOnHand) || 0,
    moq: req.body.moq !== undefined ? Math.max(0, Number(req.body.moq) || 0) : undefined,
  };

  db.products.unshift(newProduct);
  saveDatabase(db);
  res.status(201).json(newProduct);
});

app.put('/api/products/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const index = db.products.findIndex((p) => p.id === id);
  if (index === -1) return res.status(404).json({ error: 'Product not found.' });

  const category = req.body.category !== undefined ? req.body.category.trim() : db.products[index].category;
  if (category && db.categories && !db.categories.some((c) => c.toLowerCase() === category.toLowerCase())) {
    db.categories.push(category);
  }

  db.products[index] = { ...db.products[index], ...stripDangerousKeys(req.body), category };
  saveDatabase(db);
  res.json(db.products[index]);
});

app.delete('/api/products/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  db.products = db.products.filter((p) => p.id !== id);
  saveDatabase(db);
  res.json({ success: true });
});

// ----------------------------------------------------
// Tax Invoices & Credit Control Routes
// ----------------------------------------------------
app.get('/api/invoices', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDatabase();
  if (req.session?.role === 'merchant') {
    const cid = req.session.customerId;
    return res.json(cid ? db.invoices.filter((inv) => inv.customerId === cid) : []);
  }
  res.json(db.invoices);
});

app.post('/api/invoices', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  const invoiceNumber = req.body.invoiceNumber || generateSequentialCode('INV', db.invoices.length);

  const items = req.body.items || [];
  const subtotal = items.reduce((acc: number, item: any) => acc + (Number(item.subtotal) || 0), 0);
  const vatTotal = items.reduce((acc: number, item: any) => acc + (Number(item.vatAmount) || 0), 0);
  const discountTotal = items.reduce((acc: number, item: any) => {
    const raw = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
    const disc = raw * ((Number(item.discountPercent) || 0) / 100);
    return acc + disc;
  }, 0);
  const grandTotal = subtotal + vatTotal;
  const amountPaid = Number(req.body.amountPaid) || 0;
  const balanceDue = Math.max(0, grandTotal - amountPaid);

  let status = req.body.status || 'Draft';
  if (amountPaid >= grandTotal && grandTotal > 0) {
    status = 'Paid';
  } else if (amountPaid > 0 && amountPaid < grandTotal) {
    status = 'Partial';
  }

  const newInvoice: Invoice = {
    id: 'inv_' + Date.now(),
    invoiceNumber,
    customerId: req.body.customerId,
    customerName: req.body.customerName,
    customerTradingName: req.body.customerTradingName || req.body.customerName,
    branchId: req.body.branchId,
    branchName: req.body.branchName,
    deliveryAddress: req.body.deliveryAddress || '',
    customerVat: req.body.customerVat || '',
    issueDate: req.body.issueDate || new Date().toISOString().split('T')[0],
    dueDate: req.body.dueDate || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    items,
    subtotal: Math.round(subtotal * 100) / 100,
    vatTotal: Math.round(vatTotal * 100) / 100,
    discountTotal: Math.round(discountTotal * 100) / 100,
    grandTotal: Math.round(grandTotal * 100) / 100,
    amountPaid: Math.round(amountPaid * 100) / 100,
    balanceDue: Math.round(balanceDue * 100) / 100,
    status,
    notes: req.body.notes || '',
    linkedDeliveryNoteId: req.body.linkedDeliveryNoteId,
    linkedQuotationId: req.body.linkedQuotationId,
    createdAt: new Date().toISOString(),
    createdBy: req.body.createdBy || 'System Admin',
  };

  // Check if user requested auto-generation of delivery note
  if (req.body.autoGenerateDeliveryNote) {
    const dnNumber = generateSequentialCode('DN', db.deliveryNotes.length);
    const newDn: DeliveryNote = {
      id: 'dn_' + Date.now(),
      deliveryNoteNumber: dnNumber,
      invoiceId: newInvoice.id,
      invoiceNumber: newInvoice.invoiceNumber,
      customerId: newInvoice.customerId,
      customerName: newInvoice.customerName,
      branchId: newInvoice.branchId,
      branchName: newInvoice.branchName || newInvoice.customerTradingName,
      deliveryAddress: newInvoice.deliveryAddress,
      recipientName: req.body.recipientName || '',
      recipientPhone: req.body.recipientPhone || '',
      driverName: req.body.driverName || 'Dispatch Driver',
      vehicleReg: req.body.vehicleReg || '',
      dispatchDate: new Date().toISOString(),
      specialInstructions: req.body.specialInstructions || 'Handle with care. Return delivery crates upon dropoff.',
      items: items.map((it: any) => ({
        id: 'dn_it_' + Math.random().toString(36).substring(2, 7),
        sku: it.sku,
        description: it.description,
        packSize: it.packSize,
        quantityOrdered: it.quantity,
        quantityDelivered: it.quantity,
      })),
      status: 'Draft',
      notes: `Linked to Tax Invoice ${newInvoice.invoiceNumber}`,
      createdAt: new Date().toISOString(),
    };
    db.deliveryNotes.unshift(newDn);
    newInvoice.linkedDeliveryNoteId = newDn.id;
  }

  db.invoices.unshift(newInvoice);
  saveDatabase(db);
  res.status(201).json(newInvoice);
});

app.put('/api/invoices/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const index = db.invoices.findIndex((i) => i.id === id);
  if (index === -1) return res.status(404).json({ error: 'Invoice not found.' });

  const current = db.invoices[index];
  const items = req.body.items !== undefined ? req.body.items : current.items;

  let subtotal = current.subtotal;
  let vatTotal = current.vatTotal;
  let discountTotal = current.discountTotal;
  let grandTotal = current.grandTotal;

  if (req.body.items !== undefined) {
    subtotal = items.reduce((acc: number, item: any) => acc + (Number(item.subtotal) || 0), 0);
    vatTotal = items.reduce((acc: number, item: any) => acc + (Number(item.vatAmount) || 0), 0);
    discountTotal = items.reduce((acc: number, item: any) => {
      const raw = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
      const disc = raw * ((Number(item.discountPercent) || 0) / 100);
      return acc + disc;
    }, 0);
    grandTotal = subtotal + vatTotal;
  }

  const amountPaid = req.body.amountPaid !== undefined ? Number(req.body.amountPaid) : current.amountPaid;
  const balanceDue = Math.max(0, grandTotal - amountPaid);

  let status = req.body.status !== undefined ? req.body.status : current.status;
  if (amountPaid >= grandTotal && grandTotal > 0) {
    status = 'Paid';
  } else if (amountPaid > 0 && amountPaid < grandTotal) {
    status = 'Partial';
  }

  db.invoices[index] = {
    ...current,
    ...stripDangerousKeys(req.body),
    items,
    subtotal: Math.round(subtotal * 100) / 100,
    vatTotal: Math.round(vatTotal * 100) / 100,
    discountTotal: Math.round(discountTotal * 100) / 100,
    grandTotal: Math.round(grandTotal * 100) / 100,
    amountPaid: Math.round(amountPaid * 100) / 100,
    balanceDue: Math.round(balanceDue * 100) / 100,
    status,
  };

  saveDatabase(db);
  res.json(db.invoices[index]);
});

app.post('/api/invoices/:id/clone', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const original = db.invoices.find((i) => i.id === id);
  if (!original) return res.status(404).json({ error: 'Invoice not found.' });

  const newInvoiceNumber = generateSequentialCode('INV', db.invoices.length);
  const cloned: Invoice = {
    ...original,
    id: 'inv_' + Date.now(),
    invoiceNumber: newInvoiceNumber,
    issueDate: new Date().toISOString().split('T')[0],
    dueDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    amountPaid: 0,
    balanceDue: original.grandTotal,
    status: 'Draft',
    linkedDeliveryNoteId: undefined,
    linkedQuotationId: undefined,
    createdAt: new Date().toISOString(),
    notes: `Cloned from ${original.invoiceNumber}. ${original.notes}`,
  };

  db.invoices.unshift(cloned);
  saveDatabase(db);
  res.status(201).json(cloned);
});

app.post('/api/invoices/:id/generate-delivery-note', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const invoice = db.invoices.find((i) => i.id === id);
  if (!invoice) return res.status(404).json({ error: 'Invoice not found.' });

  const dnNumber = generateSequentialCode('DN', db.deliveryNotes.length);
  const newDn: DeliveryNote = {
    id: 'dn_' + Date.now(),
    deliveryNoteNumber: dnNumber,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    customerId: invoice.customerId,
    customerName: invoice.customerName,
    branchId: invoice.branchId,
    branchName: invoice.branchName || invoice.customerTradingName,
    deliveryAddress: invoice.deliveryAddress,
    recipientName: req.body.recipientName || '',
    recipientPhone: req.body.recipientPhone || '',
    driverName: req.body.driverName || 'Dispatch Driver',
    vehicleReg: req.body.vehicleReg || '',
    dispatchDate: new Date().toISOString(),
    specialInstructions: req.body.specialInstructions || 'Handle with care. Return delivery crates upon dropoff.',
    items: invoice.items.map((it) => ({
      id: 'dn_it_' + Math.random().toString(36).substring(2, 7),
      sku: it.sku,
      description: it.description,
      packSize: it.packSize,
      quantityOrdered: it.quantity,
      quantityDelivered: it.quantity,
    })),
    status: 'Draft',
    notes: `Generated from Tax Invoice ${invoice.invoiceNumber}`,
    createdAt: new Date().toISOString(),
  };

  invoice.linkedDeliveryNoteId = newDn.id;
  db.deliveryNotes.unshift(newDn);
  saveDatabase(db);
  res.status(201).json({ deliveryNote: newDn, invoice });
});

app.delete('/api/invoices/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  db.invoices = db.invoices.filter((i) => i.id !== id);
  saveDatabase(db);
  res.json({ success: true });
});

// ----------------------------------------------------
// Delivery Notes & POD Routes
// ----------------------------------------------------
app.get('/api/delivery-notes', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDatabase();
  if (req.session?.role === 'merchant') {
    const cid = req.session.customerId;
    return res.json(cid ? db.deliveryNotes.filter((d) => d.customerId === cid) : []);
  }
  res.json(db.deliveryNotes);
});

app.post('/api/delivery-notes', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  const dnNumber = req.body.deliveryNoteNumber || generateSequentialCode('DN', db.deliveryNotes.length);

  const newDn: DeliveryNote = {
    id: 'dn_' + Date.now(),
    deliveryNoteNumber: dnNumber,
    invoiceId: req.body.invoiceId || '',
    invoiceNumber: req.body.invoiceNumber || '',
    customerId: req.body.customerId,
    customerName: req.body.customerName,
    branchId: req.body.branchId,
    branchName: req.body.branchName,
    deliveryAddress: req.body.deliveryAddress,
    recipientName: req.body.recipientName,
    recipientPhone: req.body.recipientPhone,
    driverName: req.body.driverName || 'Dispatch Driver',
    vehicleReg: req.body.vehicleReg || '',
    dispatchDate: req.body.dispatchDate || new Date().toISOString(),
    deliveryDate: req.body.deliveryDate,
    specialInstructions: req.body.specialInstructions || '',
    items: req.body.items || [],
    status: req.body.status || 'Draft',
    podSignature: req.body.podSignature,
    podReceivedBy: req.body.podReceivedBy,
    podReceivedAt: req.body.podReceivedAt,
    notes: req.body.notes || '',
    createdAt: new Date().toISOString(),
  };

  db.deliveryNotes.unshift(newDn);
  saveDatabase(db);
  res.status(201).json(newDn);
});

app.put('/api/delivery-notes/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const index = db.deliveryNotes.findIndex((d) => d.id === id);
  if (index === -1) return res.status(404).json({ error: 'Delivery note not found.' });

  db.deliveryNotes[index] = { ...db.deliveryNotes[index], ...stripDangerousKeys(req.body) };
  saveDatabase(db);
  res.json(db.deliveryNotes[index]);
});

app.post('/api/delivery-notes/:id/pod', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const { podSignature, podReceivedBy, podReceivedAt, notes } = req.body;
  const db = getDatabase();
  const dn = db.deliveryNotes.find((d) => d.id === id);
  if (!dn) return res.status(404).json({ error: 'Delivery note not found.' });

  dn.podSignature = podSignature;
  dn.podReceivedBy = podReceivedBy;
  dn.podReceivedAt = podReceivedAt || new Date().toISOString();
  dn.deliveryDate = podReceivedAt || new Date().toISOString();
  dn.status = 'Delivered';
  if (notes) dn.notes = `${dn.notes ? dn.notes + ' ' : ''}${notes}`;

  saveDatabase(db);
  res.json(dn);
});

app.delete('/api/delivery-notes/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  db.deliveryNotes = db.deliveryNotes.filter((d) => d.id !== id);
  saveDatabase(db);
  res.json({ success: true });
});

// ----------------------------------------------------
// Quotations Routes & 1-Click Conversion
// ----------------------------------------------------
app.get('/api/quotations', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDatabase();
  if (req.session?.role === 'merchant') {
    const cid = req.session.customerId;
    return res.json(cid ? db.quotations.filter((q) => q.customerId === cid) : []);
  }
  res.json(db.quotations);
});

app.post('/api/quotations', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  const quoteNumber = req.body.quoteNumber || generateSequentialCode('QTE', db.quotations.length);

  const items = req.body.items || [];
  const subtotal = items.reduce((acc: number, item: any) => acc + (Number(item.subtotal) || 0), 0);
  const vatTotal = items.reduce((acc: number, item: any) => acc + (Number(item.vatAmount) || 0), 0);
  const discountTotal = items.reduce((acc: number, item: any) => {
    const raw = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
    const disc = raw * ((Number(item.discountPercent) || 0) / 100);
    return acc + disc;
  }, 0);
  const grandTotal = subtotal + vatTotal;

  const newQuote: Quotation = {
    id: 'qte_' + Date.now(),
    quoteNumber,
    customerId: req.body.customerId,
    customerName: req.body.customerName,
    customerTradingName: req.body.customerTradingName || req.body.customerName,
    branchId: req.body.branchId,
    branchName: req.body.branchName,
    issueDate: req.body.issueDate || new Date().toISOString().split('T')[0],
    expiryDate: req.body.expiryDate || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    items,
    subtotal: Math.round(subtotal * 100) / 100,
    vatTotal: Math.round(vatTotal * 100) / 100,
    discountTotal: Math.round(discountTotal * 100) / 100,
    grandTotal: Math.round(grandTotal * 100) / 100,
    status: req.body.status || 'Draft',
    terms: req.body.terms || 'Strictly 30 days quote validity.',
    createdAt: new Date().toISOString(),
  };

  db.quotations.unshift(newQuote);
  saveDatabase(db);
  res.status(201).json(newQuote);
});

app.put('/api/quotations/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const index = db.quotations.findIndex((q) => q.id === id);
  if (index === -1) return res.status(404).json({ error: 'Quotation not found.' });

  const current = db.quotations[index];
  const items = req.body.items !== undefined ? req.body.items : current.items;

  let subtotal = current.subtotal;
  let vatTotal = current.vatTotal;
  let discountTotal = current.discountTotal;
  let grandTotal = current.grandTotal;

  if (req.body.items !== undefined) {
    subtotal = items.reduce((acc: number, item: any) => acc + (Number(item.subtotal) || 0), 0);
    vatTotal = items.reduce((acc: number, item: any) => acc + (Number(item.vatAmount) || 0), 0);
    discountTotal = items.reduce((acc: number, item: any) => {
      const raw = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
      const disc = raw * ((Number(item.discountPercent) || 0) / 100);
      return acc + disc;
    }, 0);
    grandTotal = subtotal + vatTotal;
  }

  db.quotations[index] = {
    ...current,
    ...stripDangerousKeys(req.body),
    items,
    subtotal: Math.round(subtotal * 100) / 100,
    vatTotal: Math.round(vatTotal * 100) / 100,
    discountTotal: Math.round(discountTotal * 100) / 100,
    grandTotal: Math.round(grandTotal * 100) / 100,
  };

  saveDatabase(db);
  res.json(db.quotations[index]);
});

// 1-Click Conversion to Active Tax Invoice & Delivery Note
app.post('/api/quotations/:id/convert', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const quote = db.quotations.find((q) => q.id === id);
  if (!quote) return res.status(404).json({ error: 'Quotation not found.' });

  const customer = db.customers.find((c) => c.id === quote.customerId);
  const branch = customer?.branches.find((b) => b.id === quote.branchId);

  const invoiceNumber = generateSequentialCode('INV', db.invoices.length);
  const dnNumber = generateSequentialCode('DN', db.deliveryNotes.length);

  // 1. Create Tax Invoice
  const newInvoice: Invoice = {
    id: 'inv_' + Date.now(),
    invoiceNumber,
    customerId: quote.customerId,
    customerName: quote.customerName,
    customerTradingName: quote.customerTradingName,
    branchId: quote.branchId,
    branchName: quote.branchName || branch?.branchName,
    deliveryAddress: branch?.deliveryAddress || customer?.branches[0]?.deliveryAddress || 'Standard Delivery',
    customerVat: customer?.vatNumber || '',
    issueDate: new Date().toISOString().split('T')[0],
    dueDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    items: quote.items,
    subtotal: quote.subtotal,
    vatTotal: quote.vatTotal,
    discountTotal: quote.discountTotal,
    grandTotal: quote.grandTotal,
    amountPaid: 0,
    balanceDue: quote.grandTotal,
    status: 'Sent',
    notes: `Converted from Quotation ${quote.quoteNumber}. ${quote.terms}`,
    linkedQuotationId: quote.id,
    createdAt: new Date().toISOString(),
    createdBy: 'Quotation Conversion',
  };

  // 2. Create Linked Delivery Note
  const newDn: DeliveryNote = {
    id: 'dn_' + (Date.now() + 1),
    deliveryNoteNumber: dnNumber,
    invoiceId: newInvoice.id,
    invoiceNumber: newInvoice.invoiceNumber,
    customerId: quote.customerId,
    customerName: quote.customerName,
    branchId: quote.branchId,
    branchName: quote.branchName || branch?.branchName || quote.customerTradingName,
    deliveryAddress: newInvoice.deliveryAddress,
    recipientName: branch?.contactPerson || customer?.primaryContact || '',
    recipientPhone: branch?.phone || customer?.primaryPhone || '',
    driverName: 'Dispatch Logistics',
    vehicleReg: '',
    dispatchDate: new Date().toISOString(),
    specialInstructions: 'Converted from accepted quotation. Check all counts upon dispatch.',
    items: quote.items.map((it) => ({
      id: 'dn_it_' + Math.random().toString(36).substring(2, 7),
      sku: it.sku,
      description: it.description,
      packSize: it.packSize,
      quantityOrdered: it.quantity,
      quantityDelivered: it.quantity,
    })),
    status: 'Draft',
    notes: `Linked to Tax Invoice ${newInvoice.invoiceNumber} (ex Quote ${quote.quoteNumber})`,
    createdAt: new Date().toISOString(),
  };

  newInvoice.linkedDeliveryNoteId = newDn.id;
  quote.status = 'Converted';
  quote.convertedInvoiceId = newInvoice.id;
  quote.convertedDeliveryNoteId = newDn.id;

  db.invoices.unshift(newInvoice);
  db.deliveryNotes.unshift(newDn);
  saveDatabase(db);

  res.status(201).json({
    success: true,
    quotation: quote,
    invoice: newInvoice,
    deliveryNote: newDn,
  });
});

app.delete('/api/quotations/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  db.quotations = db.quotations.filter((q) => q.id !== id);
  saveDatabase(db);
  res.json({ success: true });
});

// ----------------------------------------------------
// Payments & Accounts Receivable Ledger
// ----------------------------------------------------
app.get('/api/payments', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDatabase();
  if (req.session?.role === 'merchant') {
    const cid = req.session.customerId;
    return res.json(cid ? db.payments.filter((p) => p.customerId === cid) : []);
  }
  res.json(db.payments);
});

app.post('/api/payments', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  const paymentNumber = req.body.paymentNumber || generateSequentialCode('PAY', db.payments.length);

  const amount = Number(req.body.amount) || 0;
  const invoice = db.invoices.find((i) => i.id === req.body.invoiceId);

  const newPayment: Payment = {
    id: 'pay_' + Date.now(),
    paymentNumber,
    invoiceId: req.body.invoiceId || '',
    invoiceNumber: req.body.invoiceNumber || invoice?.invoiceNumber || '',
    customerId: req.body.customerId || invoice?.customerId || '',
    customerName: req.body.customerName || invoice?.customerName || '',
    paymentDate: req.body.paymentDate || new Date().toISOString().split('T')[0],
    amount: Math.round(amount * 100) / 100,
    paymentMethod: req.body.paymentMethod || 'Bank Transfer / EFT',
    referenceNumber: req.body.referenceNumber || '',
    notes: req.body.notes || '',
    recordedBy: req.body.recordedBy || 'Accounts Officer',
    createdAt: new Date().toISOString(),
  };

  // Reconcile and update invoice balance
  if (invoice) {
    invoice.amountPaid = Math.round((invoice.amountPaid + amount) * 100) / 100;
    invoice.balanceDue = Math.max(0, Math.round((invoice.grandTotal - invoice.amountPaid) * 100) / 100);

    if (invoice.balanceDue <= 0.01) {
      invoice.status = 'Paid';
    } else if (invoice.amountPaid > 0) {
      invoice.status = 'Partial';
    }
  }

  db.payments.unshift(newPayment);
  saveDatabase(db);
  res.status(201).json({ payment: newPayment, updatedInvoice: invoice });
});

app.delete('/api/payments/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const payment = db.payments.find((p) => p.id === id);
  if (!payment) return res.status(404).json({ error: 'Payment not found.' });

  // Reverse payment from invoice balance if linked
  if (payment.invoiceId) {
    const invoice = db.invoices.find((i) => i.id === payment.invoiceId);
    if (invoice) {
      invoice.amountPaid = Math.max(0, Math.round((invoice.amountPaid - payment.amount) * 100) / 100);
      invoice.balanceDue = Math.max(0, Math.round((invoice.grandTotal - invoice.amountPaid) * 100) / 100);
      if (invoice.amountPaid <= 0) {
        invoice.status = 'Sent';
      } else if (invoice.balanceDue > 0) {
        invoice.status = 'Partial';
      } else {
        invoice.status = 'Paid';
      }
    }
  }

  db.payments = db.payments.filter((p) => p.id !== id);
  saveDatabase(db);
  res.json({ success: true });
});

// ----------------------------------------------------
// CRM Sales Leads & Communications Hub
// ----------------------------------------------------
app.get('/api/leads', requireAdmin, (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json(db.leads);
});

app.post('/api/leads', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  const newLead: Lead = {
    id: 'lead_' + Date.now(),
    title: req.body.title,
    companyName: req.body.companyName,
    contactPerson: req.body.contactPerson || '',
    email: req.body.email || '',
    phone: req.body.phone || '',
    stage: req.body.stage || 'New',
    estimatedValue: Number(req.body.estimatedValue) || 0,
    probability: Number(req.body.probability) || 20,
    notes: req.body.notes || '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  db.leads.unshift(newLead);
  saveDatabase(db);
  res.status(201).json(newLead);
});

app.put('/api/leads/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const index = db.leads.findIndex((l) => l.id === id);
  if (index === -1) return res.status(404).json({ error: 'Lead not found.' });

  db.leads[index] = { ...db.leads[index], ...stripDangerousKeys(req.body), updatedAt: new Date().toISOString() };
  saveDatabase(db);
  res.json(db.leads[index]);
});

app.delete('/api/leads/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  db.leads = db.leads.filter((l) => l.id !== id);
  saveDatabase(db);
  res.json({ success: true });
});

app.get('/api/communications', requireAdmin, (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json(db.communications);
});

app.post('/api/communications', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  const newComm: CommunicationLog = {
    id: 'comm_' + Date.now(),
    targetType: req.body.targetType || 'customer',
    targetId: req.body.targetId || '',
    targetName: req.body.targetName || '',
    type: req.body.type || 'Email',
    subject: req.body.subject,
    content: req.body.content,
    direction: req.body.direction || 'Outbound',
    date: req.body.date || new Date().toISOString(),
    author: req.body.author || 'System User',
  };

  db.communications.unshift(newComm);
  saveDatabase(db);
  res.status(201).json(newComm);
});

// ----------------------------------------------------
// Database Explorer, Backup & Portability Routes
// ----------------------------------------------------
app.get('/api/database/backup', requireAdmin, (_req: Request, res: Response) => {
  const db = getDatabase();
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename=ApexERP_Backup_${new Date().toISOString().split('T')[0]}.json`);
  res.send(JSON.stringify(db, null, 2));
});

app.post('/api/database/restore', requireAdmin, dbRestoreRateLimit, (req: Request, res: Response) => {
  try {
    const importedDb = stripDangerousKeys(req.body) as ERPDatabase;
    if (!importedDb || !importedDb.company || !Array.isArray(importedDb.users)) {
      return res.status(400).json({ error: 'Invalid ERP backup file structure.' });
    }
    saveDatabase(importedDb);
    res.json({ success: true, message: 'Database successfully restored.' });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to restore database: ' + err.message });
  }
});

app.post('/api/database/purge', requireAdmin, dbPurgeRateLimit, (_req: Request, res: Response) => {
  const db = getDatabase();
  // Clean wipe all fake and dummy data completely
  db.users = (db.users || []).filter((u) => u.role === 'super_admin' || u.email.toLowerCase() === 'admin@savoure.co.za');
  db.customers = [];
  db.products = [];
  db.categories = [];
  db.invoices = [];
  db.deliveryNotes = [];
  db.quotations = [];
  db.payments = [];
  db.creditNotes = [];
  db.enquiries = [];
  db.merchantOrders = [];
  db.merchantReports = [];
  db.posTransactions = [];
  db.posSessions = [];
  db.productionLines = [];
  db.productionBatches = [];
  db.staff = [];
  db.payrollPayouts = [];
  db.stockPurchases = [];
  db.stockItemStatuses = [];
  db.stockMovements = [];
  db.journalEntries = [];
  db.leads = [];
  db.communications = [];
  db.loginLogs = [];
  db.liveNews = [];
  saveDatabase(db);
  res.json({ success: true, message: 'All fake and transactional records purged successfully.' });
});

app.get('/api/database/collections', requireAdmin, (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json({
    counts: {
      users: db.users.length,
      customers: db.customers.length,
      products: db.products.length,
      invoices: db.invoices.length,
      deliveryNotes: db.deliveryNotes.length,
      quotations: db.quotations.length,
      payments: db.payments.length,
      creditNotes: (db.creditNotes || []).length,
      enquiries: (db.enquiries || []).length,
      leads: db.leads.length,
      communications: db.communications.length,
    },
    raw: {
      users: db.users.map(sanitizeUserForApi),
      company: db.company,
      customers: db.customers,
      products: db.products,
      invoices: db.invoices,
      deliveryNotes: db.deliveryNotes,
      quotations: db.quotations,
      payments: db.payments,
      creditNotes: db.creditNotes || [],
      enquiries: db.enquiries || [],
      leads: db.leads,
      communications: db.communications,
    }
  });
});

// Full state sync for multi-device instant sync (requires authenticated session; secrets always stripped)
app.get('/api/sync', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDatabase();
  const safeUsers = (db.users || []).map(sanitizeUserForApi);
  if (req.session?.role === 'merchant') {
    const cid = req.session.customerId;
    const { pinCode: _pin, ...publicCompany } = db.company;
    return res.json({
      company: publicCompany,
      merchantSettings: db.merchantSettings,
      products: db.products,
      categories: db.categories,
      customers: cid ? db.customers.filter((c) => c.id === cid) : [],
      invoices: cid ? db.invoices.filter((i) => i.customerId === cid) : [],
      deliveryNotes: cid ? db.deliveryNotes.filter((d) => d.customerId === cid) : [],
      quotations: cid ? db.quotations.filter((q) => q.customerId === cid) : [],
      payments: cid ? db.payments.filter((p) => p.customerId === cid) : [],
      creditNotes: cid ? (db.creditNotes || []).filter((cn: any) => cn.customerId === cid) : [],
      merchantOrders: cid ? (db.merchantOrders || []).filter((o: any) => o.customerId === cid) : [],
      users: safeUsers.filter((u) => u.id === req.session?.uid),
      lastUpdated: db.lastUpdated,
    });
  }
  return res.json({ ...db, users: safeUsers });
});

app.post('/api/sync', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const payload = stripDangerousKeys(req.body);
    if (payload && typeof payload === 'object') {
      const current = getDatabase() as any;

      // Merchants may never overwrite users, company, settings, staff, payroll, journals, or login logs
      const sanitizedPayload: Record<string, any> = { ...payload };
      if (req.session?.role === 'merchant') {
        delete sanitizedPayload.users;
        delete sanitizedPayload.company;
        delete sanitizedPayload.merchantSettings;
        delete sanitizedPayload.loginLogs;
        delete sanitizedPayload.staff;
        delete sanitizedPayload.payrollPayouts;
        delete sanitizedPayload.journalEntries;
        delete sanitizedPayload.attendanceRecords;
      }

      // Preserve stored password hashes/secrets when clients sync sanitized user objects
      if (Array.isArray(sanitizedPayload.users) && Array.isArray(current.users)) {
        const existingById = new Map<string, User>(current.users.map((u: User) => [u.id, u]));
        sanitizedPayload.users = sanitizedPayload.users.map((incoming: User) => {
          const prev = existingById.get(incoming?.id);
          if (!prev) {
            return incoming?.password ? { ...incoming, password: hashPassword(incoming.password) } : incoming;
          }
          return {
            ...prev,
            ...incoming,
            password: incoming.password
              ? incoming.password.startsWith('scrypt$') || incoming.password.startsWith('pbkdf2$')
                ? incoming.password
                : hashPassword(incoming.password)
              : prev.password,
            totpSecret: incoming.totpSecret !== undefined ? incoming.totpSecret : prev.totpSecret,
            totpBackupCodeHashes:
              incoming.totpBackupCodeHashes !== undefined
                ? incoming.totpBackupCodeHashes
                : prev.totpBackupCodeHashes,
          };
        });
      }

      // Merge attendanceRecords by ID (keeping latest updatedAt) so worker QR punches are never lost
      let mergedAttendance = current.attendanceRecords || [];
      if (Array.isArray(sanitizedPayload.attendanceRecords)) {
        const byId = new Map<string, AttendanceRecord>();
        for (const rec of current.attendanceRecords || []) {
          if (rec?.id) byId.set(rec.id, rec);
        }
        for (const rec of sanitizedPayload.attendanceRecords as AttendanceRecord[]) {
          if (!rec?.id) continue;
          const existing = byId.get(rec.id);
          if (!existing || new Date(rec.updatedAt || rec.createdAt || 0).getTime() >= new Date(existing.updatedAt || existing.createdAt || 0).getTime()) {
            byId.set(rec.id, rec);
          }
        }
        mergedAttendance = Array.from(byId.values()).sort(
          (a, b) => new Date(b.clockInIso).getTime() - new Date(a.clockInIso).getTime()
        );
      }

      const updated: any = {
        ...current,
        ...sanitizedPayload,
        attendanceRecords: mergedAttendance,
        lastUpdated: new Date().toISOString(),
      };

      // Keep high-volume log arrays bounded on the server mirror as well
      if (Array.isArray(updated.loginLogs) && updated.loginLogs.length > 200) {
        updated.loginLogs = updated.loginLogs.slice(0, 200);
      }
      if (Array.isArray(updated.liveNews) && updated.liveNews.length > 80) {
        updated.liveNews = updated.liveNews.slice(0, 80);
      }

      saveDatabase(updated);
      res.json({ success: true, lastUpdated: updated.lastUpdated });
    } else {
      res.status(400).json({ error: 'Invalid payload' });
    }
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Sync write failed' });
  }
});

// ----------------------------------------------------
// Worker QR Clock-In / Clock-Out & Monthly Attendance Reports (South African Time - SAST)
// ----------------------------------------------------
app.get('/api/attendance', requireAdmin, (req: Request, res: Response) => {
  try {
    const db = getDatabase();
    const saNow = getSouthAfricaTimestamp();
    const monthParam = typeof req.query.month === 'string' ? req.query.month.trim() : '';
    let records = Array.isArray(db.attendanceRecords) ? [...db.attendanceRecords] : [];
    if (monthParam && /^\d{4}-\d{2}$/.test(monthParam)) {
      records = records.filter((r) => (r.saMonth || r.saDate?.slice(0, 7)) === monthParam);
    }
    records.sort((a, b) => new Date(b.clockInIso).getTime() - new Date(a.clockInIso).getTime());
    return res.json({
      records,
      saNow,
      currentMonth: saNow.saMonth,
      staffCount: (db.staff || []).length,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Unable to load attendance logs.' });
  }
});

app.post('/api/attendance/lookup', (req: Request, res: Response) => {
  try {
    const { employeeId } = req.body || {};
    const cleanId = String(employeeId || '').trim();
    if (!cleanId) {
      return res.status(400).json({ error: 'Please enter your Employee ID.' });
    }

    const db = getDatabase();
    const staffList = Array.isArray(db.staff) ? db.staff : [];
    const matched = findStaffByEmployeeId(staffList, cleanId);
    const saNow = getSouthAfricaTimestamp();

    if (!matched) {
      return res.json({
        found: false,
        saNow,
        message: 'Employee ID not found on server directory.',
      });
    }

    const records = Array.isArray(db.attendanceRecords) ? db.attendanceRecords : [];
    const activeShift =
      records.find(
        (r) =>
          r.status === 'CLOCKED_IN' &&
          (r.staffId === matched.id ||
            r.employeeCode.toUpperCase() === matched.employeeCode.toUpperCase())
      ) || null;

    return res.json({
      found: true,
      saNow,
      employee: {
        id: matched.id,
        employeeCode: matched.employeeCode,
        name: matched.name,
        role: matched.role,
        department: matched.department || 'Production',
        status: matched.status,
      },
      activeShift,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Employee lookup failed.' });
  }
});

app.post('/api/attendance/clock', async (req: Request, res: Response) => {
  try {
    const { employeeId, action, note, staffFallback } = req.body || {};
    const cleanId = String(employeeId || '').trim();
    const cleanAction = action === 'out' ? 'out' : action === 'in' ? 'in' : null;

    if (!cleanId) {
      return res.status(400).json({ error: 'Please enter your Employee ID to continue.' });
    }
    if (!cleanAction) {
      return res.status(400).json({ error: 'Invalid clock action. Scan either the Clock-In or Clock-Out QR code.' });
    }

    const db = getDatabase();
    if (!Array.isArray(db.staff)) db.staff = [];
    if (!Array.isArray(db.attendanceRecords)) db.attendanceRecords = [];

    let worker: StaffMember | undefined = findStaffByEmployeeId(db.staff, cleanId);

    // Allow verified Firestore-synced worker profile if server JSON hasn't mirrored recent staff addition yet
    if (!worker && staffFallback && typeof staffFallback === 'object' && staffFallback.id && staffFallback.employeeCode && staffFallback.name) {
      const candidate: StaffMember = {
        id: String(staffFallback.id),
        employeeCode: String(staffFallback.employeeCode),
        name: String(staffFallback.name),
        role: String(staffFallback.role || 'Bakery Staff'),
        department: String(staffFallback.department || 'Production'),
        phone: String(staffFallback.phone || ''),
        employmentType: staffFallback.employmentType || 'Full-time',
        basicSalary: Number(staffFallback.basicSalary) || 0,
        hourlyRate: Number(staffFallback.hourlyRate) || 0,
        overtimeHourlyRate: Number(staffFallback.overtimeHourlyRate) || 0,
        bankName: '',
        accountHolder: '',
        accountNumber: '',
        branchCode: '',
        startDate: getSouthAfricaTimestamp().saDate,
        status: staffFallback.status || 'Active',
      };
      worker = candidate;
    }

    if (!worker) {
      return res.status(404).json({
        error: `Employee ID "${cleanId}" was not found. Please check your Employee ID (e.g. STF-001) or ask your manager.`,
      });
    }

    if (worker.status === 'Terminated') {
      return res.status(403).json({
        error: `${worker.name} (${worker.employeeCode}) is marked as inactive/terminated and cannot clock in or out.`,
      });
    }

    const saNow = getSouthAfricaTimestamp();
    const cleanNote = typeof note === 'string' ? note.trim().slice(0, 180) : '';
    const deviceInfo = String(req.headers['user-agent'] || 'Mobile Browser').slice(0, 140);

    // Find most recent open shift for this worker
    const openShiftIdx = db.attendanceRecords.findIndex(
      (r) =>
        r.status === 'CLOCKED_IN' &&
        (r.staffId === worker!.id ||
          r.employeeCode.toUpperCase() === worker!.employeeCode.toUpperCase())
    );

    if (cleanAction === 'in') {
      if (openShiftIdx !== -1) {
        const existing = db.attendanceRecords[openShiftIdx];
        return res.status(409).json({
          error: `${worker.name} (${worker.employeeCode}) is already clocked in since ${existing.clockInSaTime.slice(0, 5)} SAST on ${existing.clockInSaDateDisplay}. Please scan the Clock-Out QR code when finishing your shift.`,
          activeShift: existing,
          saNow,
        });
      }

      const newRecord: AttendanceRecord = {
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        staffId: worker.id,
        employeeCode: worker.employeeCode,
        staffName: worker.name,
        role: worker.role,
        department: worker.department || 'Production',
        saDate: saNow.saDate,
        saMonth: saNow.saMonth,
        clockInIso: saNow.iso,
        clockInSaTime: saNow.saTime,
        clockInSaDateDisplay: saNow.saDateDisplay,
        status: 'CLOCKED_IN',
        source: 'QR_CLOCK_IN',
        clockInNote: cleanNote || undefined,
        deviceInfo,
        createdAt: saNow.iso,
        updatedAt: saNow.iso,
      };

      db.attendanceRecords.unshift(newRecord);
      saveDatabase(db);

      // Immediately notify Owner's registered phone(s) via real OS Web Push
      let pushResult = null;
      try {
        pushResult = await dispatchRealWebPush({
          audience: 'admin',
          eventType: 'staff_attendance',
          title: `Clock In: ${worker.name} (${worker.employeeCode})`,
          body: `${worker.department || worker.role} · ${saNow.saTimeShort} SAST · ${saNow.saDateDisplay}${cleanNote ? ` · ${cleanNote}` : ''}`,
          url: '/?view=admin&module=attendance&sub=live-register',
          tag: `savoure-clockin-${worker.employeeCode}-${saNow.saDate}`,
          data: {
            attendanceId: newRecord.id,
            action: 'in',
            employeeCode: worker.employeeCode,
            saDate: saNow.saDate,
            saTime: saNow.saTime,
          },
        });
      } catch (pushErr) {
        console.warn('[Attendance] Admin clock-in push warning:', pushErr);
      }

      return res.status(201).json({
        success: true,
        action: 'in',
        record: newRecord,
        saNow,
        pushNotifiedDevices: pushResult?.sent || 0,
      });
    }

    // CLOCK OUT
    if (openShiftIdx === -1) {
      return res.status(409).json({
        error: `No active Clock-In found for ${worker.name} (${worker.employeeCode}). Please scan the Clock-In QR code first.`,
        saNow,
      });
    }

    const openShift = db.attendanceRecords[openShiftIdx];
    const startMs = new Date(openShift.clockInIso).getTime();
    const endMs = new Date(saNow.iso).getTime();
    const durationMinutes = Math.max(1, Math.round((endMs - startMs) / 60000));
    const { regularMinutes, overtimeMinutes } = splitRegularAndOvertime(durationMinutes);

    const updatedRecord: AttendanceRecord = {
      ...openShift,
      clockOutIso: saNow.iso,
      clockOutSaTime: saNow.saTime,
      clockOutSaDateDisplay: saNow.saDateDisplay,
      durationMinutes,
      regularMinutes,
      overtimeMinutes,
      status: 'COMPLETED',
      source: 'QR_CLOCK_OUT',
      clockOutNote: cleanNote || undefined,
      updatedAt: saNow.iso,
    };

    db.attendanceRecords[openShiftIdx] = updatedRecord;
    saveDatabase(db);

    let pushResult = null;
    try {
      const durationLabel = formatDurationHM(durationMinutes);
      pushResult = await dispatchRealWebPush({
        audience: 'admin',
        eventType: 'staff_attendance',
        title: `Clock Out: ${worker.name} (${worker.employeeCode})`,
        body: `Clocked out at ${saNow.saTimeShort} SAST · Shift: ${durationLabel}${overtimeMinutes > 0 ? ` (${formatDurationHM(overtimeMinutes)} OT)` : ''} · ${saNow.saDateDisplay}`,
        url: '/?view=admin&module=attendance&sub=live-register',
        tag: `savoure-clockout-${worker.employeeCode}-${saNow.saDate}`,
        data: {
          attendanceId: updatedRecord.id,
          action: 'out',
          employeeCode: worker.employeeCode,
          durationMinutes,
          saDate: saNow.saDate,
          saTime: saNow.saTime,
        },
      });
    } catch (pushErr) {
      console.warn('[Attendance] Admin clock-out push warning:', pushErr);
    }

    return res.json({
      success: true,
      action: 'out',
      record: updatedRecord,
      saNow,
      pushNotifiedDevices: pushResult?.sent || 0,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Clock-in/out recording failed.' });
  }
});

app.get('/api/attendance/monthly-report', requireAdmin, (req: Request, res: Response) => {
  try {
    const db = getDatabase();
    const monthParam =
      typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : getCurrentSouthAfricaMonth();
    const deptParam =
      typeof req.query.department === 'string' && req.query.department.trim()
        ? req.query.department.trim()
        : 'ALL';

    const report = buildMonthlyAttendanceReport(
      db.attendanceRecords || [],
      db.staff || [],
      monthParam,
      deptParam
    );
    return res.json(report);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Unable to generate monthly attendance report.' });
  }
});

app.post('/api/attendance/send-monthly-report-push', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { month, totalWorkers, totalShifts, totalHoursLabel, overtimeHoursLabel } = req.body || {};
    const db = getDatabase();
    const targetMonth =
      typeof month === 'string' && /^\d{4}-\d{2}$/.test(month)
        ? month
        : getCurrentSouthAfricaMonth();
    const report = buildMonthlyAttendanceReport(db.attendanceRecords || [], db.staff || [], targetMonth);

    const workersCount = typeof totalWorkers === 'number' ? totalWorkers : report.totalWorkersActive;
    const shiftsCount = typeof totalShifts === 'number' ? totalShifts : report.totalShifts;
    const hoursText = typeof totalHoursLabel === 'string' ? totalHoursLabel : formatDurationHM(report.totalMinutes);
    const otText = typeof overtimeHoursLabel === 'string' ? overtimeHoursLabel : formatDurationHM(report.overtimeMinutes);

    const pushResult = await dispatchRealWebPush({
      audience: 'admin',
      eventType: 'staff_attendance',
      title: `Monthly Attendance Report — ${report.monthLabel}`,
      body: `${workersCount} workers · ${shiftsCount} shifts · ${hoursText} total (${otText} OT). Tap to open & export report.`,
      url: '/?view=admin&module=attendance&sub=monthly-reports',
      tag: `savoure-monthly-attendance-${targetMonth}`,
      bypassPreferences: true,
      data: { month: targetMonth, type: 'monthly_attendance_report' },
    });

    return res.json({
      success: true,
      month: targetMonth,
      monthLabel: report.monthLabel,
      pushResult,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to send monthly report notification.' });
  }
});

// ----------------------------------------------------
// Real Device Web Push Notifications (W3C Push API + VAPID)
// Strict Admin vs Client isolation, multi-device per user, auto-pruning of expired tokens
// ----------------------------------------------------
function sanitizeRelativePushUrl(rawUrl: unknown, fallback: string): string {
  if (typeof rawUrl !== 'string') return fallback;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return fallback;
  return trimmed.slice(0, 300);
}

function verifyAudienceAccess(userId: string, audience: PushAudience): { ok: boolean; user?: User; error?: string } {
  const cleanId = String(userId || '').trim();
  if (!cleanId) {
    return { ok: false, error: 'Authenticated userId is required.' };
  }
  const db = getDatabase();
  const matched = db.users.find((u) => u.id === cleanId);
  if (matched) {
    if (matched.status === 'inactive') {
      return { ok: false, error: 'Account is inactive.' };
    }
    if (audience === 'admin' && matched.role === 'merchant') {
      return { ok: false, error: 'Merchant accounts cannot register for administrator push notifications.' };
    }
    if (audience === 'client' && matched.role !== 'merchant') {
      return { ok: false, error: 'Administrator accounts must use administrator push notifications.' };
    }
    return { ok: true, user: matched };
  }
  // Allow Firestore-synced users not yet flushed to local JSON, except explicit merchant IDs cannot claim admin
  if (audience === 'admin' && cleanId.toLowerCase().startsWith('mch_')) {
    return { ok: false, error: 'Merchant accounts cannot register for administrator push notifications.' };
  }
  return { ok: true };
}

// Public VAPID key (never exposes private key)
app.get('/api/push/vapid-public-key', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const cfg = getPublicVapidConfig();
    return res.json(cfg);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load VAPID public key.' });
  }
});

// Register or refresh a device push subscription for an authenticated Admin or Client user
app.post('/api/push/subscribe', async (req: Request, res: Response) => {
  try {
    await ensurePushStoreSynced();
    const {
      userId,
      userName,
      userEmail,
      audience,
      deviceId,
      deviceLabel,
      platform,
      isMobile,
      isStandalone,
      subscription,
    } = req.body || {};

    if (audience !== 'admin' && audience !== 'client') {
      return res.status(400).json({ error: 'Invalid audience. Must be "admin" or "client".' });
    }

    const access = verifyAudienceAccess(userId, audience);
    if (!access.ok) {
      return res.status(403).json({ error: access.error });
    }

    const validSub = validatePushSubscription(subscription);
    if (!validSub) {
      return res.status(400).json({ error: 'Invalid Web Push subscription payload. HTTPS endpoint and encryption keys are required.' });
    }

    const result = await registerPushDevice({
      userId: String(userId).trim(),
      userName: access.user?.name || (typeof userName === 'string' ? userName.slice(0, 100) : undefined),
      userEmail: access.user?.email || (typeof userEmail === 'string' ? userEmail.slice(0, 120) : undefined),
      audience,
      deviceId: typeof deviceId === 'string' ? deviceId.slice(0, 100) : undefined,
      deviceLabel: typeof deviceLabel === 'string' ? deviceLabel : undefined,
      platform: typeof platform === 'string' ? platform : undefined,
      isMobile: Boolean(isMobile),
      isStandalone: Boolean(isStandalone),
      subscription: validSub,
    });

    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to register push device.' });
  }
});

// Background Service Worker endpoint for pushsubscriptionchange (when iOS/Android rotates push token while app is closed)
app.post('/api/push/resubscribe', async (req: Request, res: Response) => {
  try {
    await ensurePushStoreSynced();
    const { oldEndpoint, newSubscription } = req.body || {};
    const validSub = validatePushSubscription(newSubscription);
    if (!validSub) {
      return res.status(400).json({ error: 'Invalid new subscription payload.' });
    }
    const result = await resubscribePushEndpoint({
      oldEndpoint: typeof oldEndpoint === 'string' ? oldEndpoint : undefined,
      newSubscription: validSub,
    });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to refresh push subscription.' });
  }
});

// Remove a registered device push subscription
app.post('/api/push/unsubscribe', async (req: Request, res: Response) => {
  try {
    await ensurePushStoreSynced();
    const { userId, audience, deviceId, recordId, endpoint, allowAnyAdminDevice } = req.body || {};
    if (audience !== 'admin' && audience !== 'client') {
      return res.status(400).json({ error: 'Invalid audience.' });
    }
    const access = verifyAudienceAccess(userId, audience);
    if (!access.ok) {
      return res.status(403).json({ error: access.error });
    }
    const isSuperAdmin = access.user?.role === 'super_admin';
    const result = await unregisterPushDevice({
      userId: String(userId).trim(),
      audience,
      deviceId: typeof deviceId === 'string' ? deviceId : undefined,
      recordId: typeof recordId === 'string' ? recordId : undefined,
      endpoint: typeof endpoint === 'string' ? endpoint : undefined,
      allowAnyAdminDevice: Boolean(allowAnyAdminDevice && isSuperAdmin),
    });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to unregister push device.' });
  }
});

// Get device list, preferences, and delivery history for a user (isolated by audience)
app.get('/api/push/status', async (req: Request, res: Response) => {
  try {
    await ensurePushStoreSynced();
    const userId = String(req.query.userId || '').trim();
    const audience = String(req.query.audience || '').trim() as PushAudience;
    const currentDeviceId = String(req.query.deviceId || '').trim() || undefined;

    if (audience !== 'admin' && audience !== 'client') {
      return res.status(400).json({ error: 'Invalid audience query parameter.' });
    }
    const access = verifyAudienceAccess(userId, audience);
    if (!access.ok) {
      return res.status(403).json({ error: access.error });
    }

    const status = getPushStatusForUser({ userId, audience, currentDeviceId });
    return res.json(status);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to fetch push notification status.' });
  }
});

// Update per-user event preferences (Admin or Client)
app.put('/api/push/preferences', async (req: Request, res: Response) => {
  try {
    await ensurePushStoreSynced();
    const { userId, audience, preferences } = req.body || {};
    if (audience !== 'admin' && audience !== 'client') {
      return res.status(400).json({ error: 'Invalid audience.' });
    }
    const access = verifyAudienceAccess(userId, audience);
    if (!access.ok) {
      return res.status(403).json({ error: access.error });
    }
    if (!preferences || typeof preferences !== 'object') {
      return res.status(400).json({ error: 'Preferences object is required.' });
    }
    const updated = await updateUserPushPreferences(audience, String(userId).trim(), preferences);
    return res.json({ success: true, preferences: updated });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to save push preferences.' });
  }
});

// Dispatch real OS push notifications for application events (Admin or specific Client)
app.post('/api/push/dispatch', pushDispatchRateLimit, async (req: Request, res: Response) => {
  try {
    const {
      audience,
      eventType,
      title,
      body,
      url,
      tag,
      targetUserIds,
      targetEmails,
      data,
    } = req.body || {};

    if (audience !== 'admin' && audience !== 'client') {
      return res.status(400).json({ error: 'Invalid audience.' });
    }
    if (!title || typeof title !== 'string' || !body || typeof body !== 'string') {
      return res.status(400).json({ error: 'Notification title and body are required.' });
    }

    const safeUrl = sanitizeRelativePushUrl(
      url,
      audience === 'admin' ? '/?view=admin&module=dashboard' : '/?view=merchant&tab=my-orders'
    );

    const result = await dispatchRealWebPush({
      audience,
      eventType: (eventType || 'message') as PushEventType,
      title: title.slice(0, 120),
      body: body.slice(0, 260),
      url: safeUrl,
      tag: typeof tag === 'string' ? tag.slice(0, 80) : undefined,
      targetUserIds: Array.isArray(targetUserIds) ? targetUserIds.map(String) : undefined,
      targetEmails: Array.isArray(targetEmails) ? targetEmails.map(String) : undefined,
      data: data && typeof data === 'object' ? data : undefined,
    });

    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Push dispatch failed.' });
  }
});

// REAL Admin Test Push Notification (no simulation — sends actual OS push via Web Push gateway)
// Supports optional delaySeconds (0..30) so the owner can close/lock their phone and test background delivery
app.post('/api/push/test-admin', requireAdmin, pushTestRateLimit, async (req: Request, res: Response) => {
  try {
    await ensurePushStoreSynced(true);
    const { userId, includeAllAdminDevices, delaySeconds } = req.body || {};
    const access = verifyAudienceAccess(userId, 'admin');
    if (!access.ok) {
      return res.status(403).json({ error: access.error });
    }

    const status = getPushStatusForUser({ userId: String(userId).trim(), audience: 'admin' });
    const targetIds = includeAllAdminDevices ? undefined : [String(userId).trim()];
    const candidateCount = includeAllAdminDevices
      ? (status.allAdminDevices?.length || 0)
      : status.devices.length;

    if (candidateCount === 0) {
      return res.status(400).json({
        ok: false,
        sent: 0,
        failed: 0,
        pruned: 0,
        totalTargeted: 0,
        error: 'No registered administrator device found. Tap "Enable Push on This Device" on your phone or browser first.',
      });
    }

    const safeDelay = Math.max(0, Math.min(30, Math.round(Number(delaySeconds) || 0)));
    if (safeDelay > 0) {
      // Wait inside the active request so Cloud Run keeps full CPU allocated until APNs/FCM delivery completes
      await new Promise<void>((resolve) => setTimeout(resolve, safeDelay * 1000));
    }

    const saNow = getSouthAfricaTimestamp();
    const result = await dispatchRealWebPush({
      audience: 'admin',
      eventType: 'test',
      title: safeDelay > 0 ? 'Savouré Background Push Verified' : 'Savouré Admin — Real Push Verified',
      body:
        safeDelay > 0
          ? `Delivered while app closed at ${saNow.saTime} SAST. Tap to open Savouré ERP.`
          : `Live device push delivered at ${saNow.saTime} SAST. Tap to open your Savouré ERP dashboard.`,
      url: '/?view=admin&module=dashboard',
      targetUserIds: targetIds,
      bypassPreferences: true,
      data: { isTest: true, backgroundTest: safeDelay > 0, sentAt: saNow.iso },
    });

    return res.json({
      ...result,
      scheduled: safeDelay > 0,
      delaySeconds: safeDelay > 0 ? safeDelay : undefined,
      message:
        result.sent > 0
          ? `Real OS push notification delivered to ${result.sent} registered administrator device${result.sent === 1 ? '' : 's'}.`
          : 'Push delivery failed. Check the device errors below or re-enable notifications on your phone.',
    });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Failed to send test admin push notification.' });
  }
});

// REAL Client Test Push Notification (strictly only to that client's registered devices)
app.post('/api/push/test-client', requireAuth, pushTestRateLimit, async (req: Request, res: Response) => {
  try {
    await ensurePushStoreSynced(true);
    const { userId, delaySeconds } = req.body || {};
    const access = verifyAudienceAccess(userId, 'client');
    if (!access.ok) {
      return res.status(403).json({ error: access.error });
    }

    const status = getPushStatusForUser({ userId: String(userId).trim(), audience: 'client' });
    if (status.devices.length === 0) {
      return res.status(400).json({
        ok: false,
        sent: 0,
        failed: 0,
        pruned: 0,
        totalTargeted: 0,
        error: 'No registered device found for your merchant account. Enable push notifications on this device first.',
      });
    }

    const safeDelay = Math.max(0, Math.min(30, Math.round(Number(delaySeconds) || 0)));
    if (safeDelay > 0) {
      // Wait inside the active request so Cloud Run keeps full CPU allocated until APNs/FCM delivery completes
      await new Promise<void>((resolve) => setTimeout(resolve, safeDelay * 1000));
    }

    const saNow = getSouthAfricaTimestamp();
    const result = await dispatchRealWebPush({
      audience: 'client',
      eventType: 'test',
      title: safeDelay > 0 ? 'Savouré Background Push Verified' : 'Savouré Merchant — Push Alerts Active',
      body:
        safeDelay > 0
          ? `Delivered while app closed at ${saNow.saTime} SAST. Tap to view your orders.`
          : `Real device notification delivered at ${saNow.saTime} SAST. You will receive your order & invoice updates here.`,
      url: '/?view=merchant&tab=my-orders',
      targetUserIds: [String(userId).trim()],
      bypassPreferences: true,
      data: { isTest: true, backgroundTest: safeDelay > 0, sentAt: saNow.iso },
    });

    return res.json({
      ...result,
      scheduled: safeDelay > 0,
      delaySeconds: safeDelay > 0 ? safeDelay : undefined,
      message:
        result.sent > 0
          ? `Real push notification delivered to ${result.sent} of your registered device${result.sent === 1 ? '' : 's'}.`
          : 'Push delivery failed. Please re-enable notifications on your device.',
    });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Failed to send test client push notification.' });
  }
});

// Legacy /api/fcm/* compatibility layer (routes order alerts through real Web Push engine)
const orderNotificationsHistory: Array<{ id: string; orderId: string; orderNumber: string; merchantName: string; total: number; title: string; body: string; timestamp: string }> = [];

app.post('/api/fcm/register-token', requireAuth, (req: Request, res: Response) => {
  const { token } = req.body || {};
  if (!token) return res.status(400).json({ error: 'Token is required.' });
  return res.json({ success: true });
});

app.post('/api/fcm/send-order-notification', requireAuth, async (req: Request, res: Response) => {
  try {
    const { orderId, orderNumber, merchantName, total, title, body } = req.body || {};
    const notificationItem = {
      id: 'notif_' + Date.now(),
      orderId: orderId || '',
      orderNumber: orderNumber || 'ORD',
      merchantName: merchantName || 'Merchant',
      total: Number(total) || 0,
      title: title || `New Order: ${orderNumber}`,
      body: body || `${merchantName} placed an order.`,
      timestamp: new Date().toISOString(),
    };
    orderNotificationsHistory.unshift(notificationItem);
    if (orderNotificationsHistory.length > 50) orderNotificationsHistory.pop();

    const delivery = await dispatchRealWebPush({
      audience: 'admin',
      eventType: 'new_order',
      title: notificationItem.title,
      body: notificationItem.body,
      url: '/?view=admin&module=merchant-orders',
      tag: `order-${notificationItem.orderId || notificationItem.orderNumber}`,
      data: { orderId: notificationItem.orderId, orderNumber: notificationItem.orderNumber },
    });

    return res.json({ success: true, deliveredToCount: delivery.sent, delivery, notification: notificationItem });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.get('/api/fcm/notifications', requireAdmin, (_req: Request, res: Response) => {
  res.json({ notifications: orderNotificationsHistory });
});

// ----------------------------------------------------
// Live News24 (South Africa) RSS Feed Proxy & Cache
// ----------------------------------------------------
export interface News24Article {
  id: string;
  title: string;
  summary: string;
  url: string;
  section: string;
  publishedAt: string;
  source: string;
}

let news24Cache: {
  fetchedAt: number;
  articles: News24Article[];
} | null = null;

const NEWS24_CACHE_TTL_MS = 3 * 60 * 1000;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec) || 32))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractXmlTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  return m ? decodeHtmlEntities(m[1]) : '';
}

function resolveNews24UrlAndSection(rawUrl: string): { url: string; section: string } {
  let cleanUrl = rawUrl.trim();
  try {
    const parsed = new URL(cleanUrl);
    if (parsed.hostname.includes('bing.com') && parsed.searchParams.get('url')) {
      cleanUrl = parsed.searchParams.get('url') || cleanUrl;
    }
  } catch {}

  let section = 'News24';
  try {
    const u = new URL(cleanUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') {
      return { url: 'https://www.news24.com/', section: 'News24' };
    }
    if (u.hostname.includes('news24.com')) {
      const seg = u.pathname.split('/').filter(Boolean)[0]?.toLowerCase() || '';
      if (seg === 'fin24') section = 'Fin24';
      else if (seg === 'sport') section = 'Sport24';
      else if (seg === 'politics') section = 'Politics';
      else if (seg === 'southafrica' || seg === 'news') section = 'South Africa';
      else if (seg === 'business') section = 'Business';
      else if (seg === 'life' || seg === 'citypress') section = 'Lifestyle';
    }
    return { url: u.toString(), section };
  } catch {
    return { url: 'https://www.news24.com/', section: 'News24' };
  }
}

function cleanNews24Summary(rawDesc: string, title: string): string {
  const cleaned = decodeHtmlEntities(rawDesc);
  if (
    !cleaned ||
    cleaned.toLowerCase().includes('shape the future with knowledge') ||
    cleaned.toLowerCase().includes('free 14-day subscription') ||
    cleaned.toLowerCase() === title.toLowerCase()
  ) {
    return '';
  }
  return cleaned.length > 220 ? `${cleaned.slice(0, 217)}...` : cleaned;
}

async function fetchLiveNews24Articles(): Promise<News24Article[]> {
  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Accept: 'application/rss+xml, application/xml, text/xml, */*',
  };

  const sources = [
    {
      kind: 'bing' as const,
      url: 'https://www.bing.com/news/search?q=site%3Anews24.com&format=rss',
      defaultSection: 'News24',
    },
    {
      kind: 'google' as const,
      url: 'https://news.google.com/rss?hl=en-ZA&gl=ZA&ceid=ZA:en',
      defaultSection: 'South Africa',
    },
    {
      kind: 'google' as const,
      url: 'https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-ZA&gl=ZA&ceid=ZA:en',
      defaultSection: 'Fin24 · Business',
    },
  ];

  const results = await Promise.allSettled(
    sources.map(async (src) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const res = await fetch(src.url, { headers, signal: controller.signal });
        if (!res.ok) return [] as News24Article[];
        const xml = await res.text();
        const items = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map((m) => m[1]);
        const parsed: News24Article[] = [];

        for (const item of items) {
          const rawTitle = extractXmlTag(item, 'title');
          const rawLink = extractXmlTag(item, 'link');
          const rawDesc = extractXmlTag(item, 'description');
          const rawPubDate = extractXmlTag(item, 'pubDate');
          const rawSource = extractXmlTag(item, 'source');

          if (src.kind === 'google') {
            const isNews24 = /news24|fin24/i.test(rawSource) || /\s[-–—]\s*(News24|Fin24)$/i.test(rawTitle);
            if (!isNews24) continue;
          }

          const title = rawTitle.replace(/\s*[-–—]\s*(News24|Fin24)\s*$/i, '').trim();
          if (!title) continue;

          const { url, section: resolvedSection } = resolveNews24UrlAndSection(rawLink);
          const section =
            resolvedSection !== 'News24'
              ? resolvedSection
              : /fin24/i.test(rawSource)
              ? 'Fin24'
              : src.defaultSection;

          const ts = Date.parse(rawPubDate);
          const publishedAt = !Number.isNaN(ts) ? new Date(ts).toISOString() : new Date().toISOString();

          parsed.push({
            id: `n24_${Buffer.from(title.toLowerCase().slice(0, 48)).toString('base64url')}`,
            title,
            summary: cleanNews24Summary(rawDesc, title),
            url: url || 'https://www.news24.com/',
            section,
            publishedAt,
            source: 'News24',
          });
        }
        return parsed;
      } finally {
        clearTimeout(timer);
      }
    })
  );

  const seenTitles = new Set<string>();
  const merged: News24Article[] = [];

  for (const res of results) {
    if (res.status !== 'fulfilled') continue;
    for (const art of res.value) {
      const key = art.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 64);
      if (!key || seenTitles.has(key)) continue;
      seenTitles.add(key);
      merged.push(art);
    }
  }

  merged.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
  return merged.slice(0, 25);
}

app.get('/api/news/news24', async (req: Request, res: Response) => {
  const forceRefresh = req.query.refresh === '1';
  const now = Date.now();

  if (!forceRefresh && news24Cache && now - news24Cache.fetchedAt < NEWS24_CACHE_TTL_MS) {
    return res.json({
      source: 'News24',
      fetchedAt: new Date(news24Cache.fetchedAt).toISOString(),
      cached: true,
      articles: news24Cache.articles,
    });
  }

  try {
    const articles = await fetchLiveNews24Articles();
    if (articles.length > 0) {
      news24Cache = { fetchedAt: now, articles };
      return res.json({
        source: 'News24',
        fetchedAt: new Date(now).toISOString(),
        cached: false,
        articles,
      });
    }

    if (news24Cache) {
      return res.json({
        source: 'News24',
        fetchedAt: new Date(news24Cache.fetchedAt).toISOString(),
        cached: true,
        articles: news24Cache.articles,
      });
    }

    return res.json({
      source: 'News24',
      fetchedAt: new Date(now).toISOString(),
      cached: false,
      articles: [],
    });
  } catch (err: any) {
    if (news24Cache) {
      return res.json({
        source: 'News24',
        fetchedAt: new Date(news24Cache.fetchedAt).toISOString(),
        cached: true,
        articles: news24Cache.articles,
      });
    }
    return res.status(502).json({
      source: 'News24',
      error: err?.message || 'Unable to reach live News24 feed.',
      articles: [],
    });
  }
});

// Fallback for unmatched API routes - always returns JSON, never HTML
app.all('/api/*', (req: Request, res: Response) => {
  res.status(404).json({ error: `API route not found: ${req.method} ${req.path}` });
});

// Global Express error handler to guarantee JSON response and prevent HTML 500 error pages
app.use((err: any, _req: Request, res: Response, _next: any) => {
  console.error('Server error:', err);
  res.status(500).json({ error: err?.message || 'Internal server error occurred.' });
});

export default app;
