import crypto from 'crypto';

const SCRYPT_PREFIX = 'scrypt$';
const PBKDF2_PREFIX = 'pbkdf2$';
const SCRYPT_KEYLEN = 64;
const SCRYPT_COST = 16384;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLEL = 1;

export function isPasswordHashed(value: string | undefined | null): boolean {
  if (!value || typeof value !== 'string') return false;
  return value.startsWith(SCRYPT_PREFIX) || value.startsWith(PBKDF2_PREFIX);
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto
    .scryptSync(plain, salt, SCRYPT_KEYLEN, {
      N: SCRYPT_COST,
      r: SCRYPT_BLOCK_SIZE,
      p: SCRYPT_PARALLEL,
    })
    .toString('hex');
  return `${SCRYPT_PREFIX}${salt}$${derived}`;
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  try {
    const a = Buffer.from(aHex, 'hex');
    const b = Buffer.from(bHex, 'hex');
    if (a.length === 0 || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Verifies a candidate password against:
 * 1. Salted scrypt$ hashes (server-generated)
 * 2. Salted pbkdf2$ hashes (client WebCrypto-generated)
 * 3. Legacy plaintext passwords (for seamless zero-lockout migration on login)
 */
export function verifyPassword(
  stored: string | undefined | null,
  candidate: string
): { valid: boolean; needsUpgrade: boolean } {
  if (!stored || typeof stored !== 'string') {
    return { valid: false, needsUpgrade: false };
  }
  const cleanCandidate = candidate || '';

  if (stored.startsWith(SCRYPT_PREFIX)) {
    const parts = stored.split('$');
    if (parts.length !== 3) return { valid: false, needsUpgrade: false };
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) return { valid: false, needsUpgrade: false };
    try {
      const derivedHex = crypto
        .scryptSync(cleanCandidate, salt, expectedHex.length / 2, {
          N: SCRYPT_COST,
          r: SCRYPT_BLOCK_SIZE,
          p: SCRYPT_PARALLEL,
        })
        .toString('hex');
      return { valid: timingSafeHexEqual(derivedHex, expectedHex), needsUpgrade: false };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }

  if (stored.startsWith(PBKDF2_PREFIX)) {
    const parts = stored.split('$');
    if (parts.length !== 4) return { valid: false, needsUpgrade: false };
    const [, iterStr, saltHex, expectedHex] = parts;
    const iterations = Number(iterStr);
    if (!Number.isFinite(iterations) || iterations < 10000 || iterations > 1_000_000 || !saltHex || !expectedHex) {
      return { valid: false, needsUpgrade: false };
    }
    try {
      const salt = Buffer.from(saltHex, 'hex');
      const derivedHex = crypto
        .pbkdf2Sync(cleanCandidate, salt, iterations, expectedHex.length / 2, 'sha256')
        .toString('hex');
      const ok = timingSafeHexEqual(derivedHex, expectedHex);
      return { valid: ok, needsUpgrade: ok };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }

  // Legacy plaintext fallback (case-insensitive tolerance matches existing logins for zero disruption)
  const exact = timingSafeEqualString(stored, cleanCandidate);
  const ci = !exact && timingSafeEqualString(stored.toLowerCase(), cleanCandidate.toLowerCase());
  const valid = exact || ci;
  return { valid, needsUpgrade: valid };
}

export function generateTempPassword(length = 14): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}
