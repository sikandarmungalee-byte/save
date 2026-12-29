const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PERIOD_SECONDS = 30;
const DIGITS = 6;

export interface TotpSetupPayload {
  secret: string;
  formattedSecret: string;
  otpauthUri: string;
  backupCodes: string[];
  backupCodeHashes: string[];
}

function bytesToBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32ToBytes(input: string): Uint8Array {
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function formatManualSecretKey(secret: string): string {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  return clean.match(/.{1,4}/g)?.join(' ') || clean;
}

function buildLocalOtpAuthUri(secret: string, accountName: string, issuer: string): string {
  const cleanIssuer = (issuer || 'Savoure Admin ERP').trim();
  const cleanAccount = (accountName || 'admin').trim();
  const label = `${encodeURIComponent(cleanIssuer)}:${encodeURIComponent(cleanAccount)}`;
  const query = new URLSearchParams({
    secret: secret.toUpperCase().replace(/[^A-Z2-7]/g, ''),
    issuer: cleanIssuer,
    algorithm: 'SHA1',
    digits: String(DIGITS),
    period: String(PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

function normalizeBackupCode(code: string): string {
  return String(code || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function generateLocalBackupCodes(count = 8): Promise<{
  backupCodes: string[];
  backupCodeHashes: string[];
}> {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const backupCodes: string[] = [];
  const backupCodeHashes: string[] = [];
  for (let i = 0; i < count; i++) {
    const rand = new Uint8Array(8);
    crypto.getRandomValues(rand);
    let raw = '';
    for (let j = 0; j < 8; j++) raw += alphabet[rand[j] % alphabet.length];
    const code = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
    backupCodes.push(code);
    backupCodeHashes.push(await sha256Hex(normalizeBackupCode(code)));
  }
  return { backupCodes, backupCodeHashes };
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function verifyTotpLocally(secret: string, code: string, windowSteps = 1): Promise<boolean> {
  const cleanSecret = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  const cleanToken = String(code || '').replace(/\s+/g, '');
  if (cleanSecret.length < 16 || !/^\d{6}$/.test(cleanToken)) return false;

  const keyBytes = base32ToBytes(cleanSecret);
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes.buffer.slice(keyBytes.byteOffset, keyBytes.byteOffset + keyBytes.byteLength) as ArrayBuffer,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );

  const nowCounter = Math.floor(Date.now() / 1000 / PERIOD_SECONDS);
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const counter = nowCounter + delta;
    const msg = new ArrayBuffer(8);
    const view = new DataView(msg);
    view.setUint32(0, Math.floor(counter / 0x100000000), false);
    view.setUint32(4, counter >>> 0, false);

    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
    const offset = sig[sig.length - 1] & 0x0f;
    const bin =
      ((sig[offset] & 0x7f) << 24) |
      ((sig[offset + 1] & 0xff) << 16) |
      ((sig[offset + 2] & 0xff) << 8) |
      (sig[offset + 3] & 0xff);
    const candidate = String(bin % 10 ** DIGITS).padStart(DIGITS, '0');
    if (constantTimeEqual(candidate, cleanToken)) return true;
  }
  return false;
}

export async function requestTotpSetup(
  accountName: string,
  issuer = 'Savoure Admin ERP'
): Promise<TotpSetupPayload> {
  try {
    const res = await fetch('/api/auth/totp/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountName, issuer }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.secret && data?.otpauthUri && Array.isArray(data?.backupCodes)) {
        return data as TotpSetupPayload;
      }
    }
  } catch {
    // Fall through to Web Crypto fallback when backend proxy is unavailable
  }

  const raw = new Uint8Array(20);
  crypto.getRandomValues(raw);
  const secret = bytesToBase32(raw);
  const { backupCodes, backupCodeHashes } = await generateLocalBackupCodes(8);
  return {
    secret,
    formattedSecret: formatManualSecretKey(secret),
    otpauthUri: buildLocalOtpAuthUri(secret, accountName, issuer),
    backupCodes,
    backupCodeHashes,
  };
}

export async function verifyTotpToken(secret: string, code: string): Promise<boolean> {
  const cleanCode = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) return false;

  try {
    const res = await fetch('/api/auth/totp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, code: cleanCode }),
    });
    if (res.ok) {
      const data = await res.json();
      if (typeof data?.valid === 'boolean') return data.valid;
    }
  } catch {
    // Fall through to Web Crypto fallback
  }

  return verifyTotpLocally(secret, cleanCode, 1);
}

export async function verifyBackupRecoveryCode(
  code: string,
  hashes: string[]
): Promise<{ valid: boolean; matchedIndex: number }> {
  const normalized = normalizeBackupCode(code);
  if (normalized.length < 6 || !Array.isArray(hashes) || hashes.length === 0) {
    return { valid: false, matchedIndex: -1 };
  }

  try {
    const res = await fetch('/api/auth/totp/verify-backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, hashes }),
    });
    if (res.ok) {
      const data = await res.json();
      if (typeof data?.valid === 'boolean' && typeof data?.matchedIndex === 'number') {
        return { valid: data.valid, matchedIndex: data.matchedIndex };
      }
    }
  } catch {
    // Fall through to Web Crypto fallback
  }

  const candidate = await sha256Hex(normalized);
  for (let i = 0; i < hashes.length; i++) {
    const stored = String(hashes[i] || '').toLowerCase();
    if (stored.length === candidate.length && constantTimeEqual(stored, candidate)) {
      return { valid: true, matchedIndex: i };
    }
  }
  return { valid: false, matchedIndex: -1 };
}

export function getSecondsRemainingInTotpWindow(): number {
  const nowSec = Math.floor(Date.now() / 1000);
  return PERIOD_SECONDS - (nowSec % PERIOD_SECONDS);
}
