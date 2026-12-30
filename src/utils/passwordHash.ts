const PBKDF2_PREFIX = 'pbkdf2$';
const SCRYPT_PREFIX = 'scrypt$';
const DEFAULT_ITERATIONS = 100_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const len = Math.floor(hex.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeStringEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function isHashedPassword(value: string | undefined | null): boolean {
  if (!value || typeof value !== 'string') return false;
  return value.startsWith(PBKDF2_PREFIX) || value.startsWith(SCRYPT_PREFIX);
}

export function isServerScryptHash(value: string | undefined | null): boolean {
  return typeof value === 'string' && value.startsWith(SCRYPT_PREFIX);
}

/**
 * Hashes a plaintext password using browser WebCrypto PBKDF2-SHA256.
 * If already hashed, returns it unchanged so double-hashing never occurs.
 */
export async function hashPasswordClient(plain: string): Promise<string> {
  if (!plain) return '';
  if (isHashedPassword(plain)) return plain;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Secure password hashing requires a modern browser over HTTPS.');
  }
  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  const enc = new TextEncoder();
  const keyMaterial = await subtle.importKey('raw', enc.encode(plain), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: DEFAULT_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return `${PBKDF2_PREFIX}${DEFAULT_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

/**
 * Verifies a password against a pbkdf2$ hash or legacy plaintext password.
 * Returns { needsServerVerify: true } for server-side scrypt$ hashes.
 */
export async function verifyPasswordClient(
  stored: string | undefined | null,
  candidate: string
): Promise<{ valid: boolean; needsUpgrade: boolean; needsServerVerify?: boolean }> {
  if (!stored || typeof stored !== 'string') {
    return { valid: false, needsUpgrade: false };
  }
  if (stored.startsWith(SCRYPT_PREFIX)) {
    return { valid: false, needsUpgrade: false, needsServerVerify: true };
  }
  if (stored.startsWith(PBKDF2_PREFIX)) {
    const parts = stored.split('$');
    if (parts.length !== 4) return { valid: false, needsUpgrade: false };
    const [, iterStr, saltHex, expectedHex] = parts;
    const iterations = Number(iterStr);
    if (!Number.isFinite(iterations) || iterations < 10000 || iterations > 1_000_000 || !saltHex || !expectedHex) {
      return { valid: false, needsUpgrade: false };
    }
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return { valid: false, needsUpgrade: false };
    const enc = new TextEncoder();
    const salt = hexToBytes(saltHex);
    const keyMaterial = await subtle.importKey('raw', enc.encode(candidate), 'PBKDF2', false, ['deriveBits']);
    const bits = await subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      expectedHex.length * 4
    );
    const derivedHex = bytesToHex(new Uint8Array(bits));
    return { valid: constantTimeStringEqual(derivedHex, expectedHex), needsUpgrade: false };
  }

  // Legacy plaintext compatibility so existing accounts are never locked out
  const exact = constantTimeStringEqual(stored, candidate);
  const ci = !exact && constantTimeStringEqual(stored.toLowerCase(), candidate.toLowerCase());
  const valid = exact || ci;
  return { valid, needsUpgrade: valid };
}

export function generateRandomPassword(length = 14): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}
