import { AdminBiometricCredential } from '../types/erp';

const BIOMETRIC_HINT_KEY = 'apex_erp_admin_biometric_hint';

export interface BiometricDeviceHint {
  userId: string;
  name: string;
  email: string;
  rpId: string;
  credentialIds: string[];
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBuffer(base64url: string): ArrayBuffer {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function detectDeviceBiometricLabel(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/iPhone/i.test(ua)) return 'iPhone (Face ID / Touch ID)';
  if (/iPad/i.test(ua)) return 'iPad (Face ID / Touch ID)';
  if (/Android/i.test(ua)) return 'Android (Fingerprint / Face Unlock)';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac (Touch ID)';
  if (/Windows/i.test(ua)) return 'Windows (Windows Hello)';
  return 'This Device (Biometrics)';
}

export async function isPlatformBiometricAvailable(): Promise<{
  supported: boolean;
  reason?: string;
}> {
  if (typeof window === 'undefined' || !window.isSecureContext) {
    return {
      supported: false,
      reason: 'Biometrics require a secure HTTPS connection.',
    };
  }

  if (typeof PublicKeyCredential === 'undefined' || !navigator.credentials) {
    return {
      supported: false,
      reason: 'This browser does not support Face ID / Fingerprint sign-in.',
    };
  }

  try {
    const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!available) {
      return {
        supported: false,
        reason: 'No built-in Face ID, Touch ID, Fingerprint, or Windows Hello sensor was detected on this device.',
      };
    }
    return { supported: true };
  } catch {
    return {
      supported: false,
      reason: 'Open this app directly in its own browser tab or installed phone app to use biometrics.',
    };
  }
}

export function getSavedBiometricHint(): BiometricDeviceHint | null {
  try {
    const raw = localStorage.getItem(BIOMETRIC_HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BiometricDeviceHint;
    if (
      !parsed?.userId ||
      !Array.isArray(parsed.credentialIds) ||
      parsed.credentialIds.length === 0
    ) {
      return null;
    }
    // Only offer biometric prompt on the matching domain/host
    if (parsed.rpId && parsed.rpId !== window.location.hostname) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveBiometricHint(hint: BiometricDeviceHint): void {
  try {
    localStorage.setItem(BIOMETRIC_HINT_KEY, JSON.stringify(hint));
  } catch {}
}

export function clearBiometricHintForUser(userId: string, credentialId?: string): void {
  try {
    const existing = getSavedBiometricHint();
    if (!existing || existing.userId !== userId) return;
    if (!credentialId) {
      localStorage.removeItem(BIOMETRIC_HINT_KEY);
      return;
    }
    const nextIds = existing.credentialIds.filter((id) => id !== credentialId);
    if (nextIds.length === 0) {
      localStorage.removeItem(BIOMETRIC_HINT_KEY);
    } else {
      localStorage.setItem(
        BIOMETRIC_HINT_KEY,
        JSON.stringify({ ...existing, credentialIds: nextIds })
      );
    }
  } catch {}
}

function mapWebAuthnError(err: any): Error {
  const name = err?.name || '';
  const msg = String(err?.message || '');
  if (name === 'NotAllowedError') {
    if (/permissions policy|not allowed in this document|iframe/i.test(msg)) {
      return new Error(
        'Biometrics are blocked inside an embedded preview frame. Open this app in its own browser tab (or your installed phone app) to use Face ID / Fingerprint.'
      );
    }
    return new Error('Biometric prompt was cancelled or timed out. Please try again.');
  }
  if (name === 'SecurityError') {
    return new Error(
      'Biometrics require opening the app directly on its own browser tab over HTTPS.'
    );
  }
  if (name === 'InvalidStateError') {
    return new Error('This device is already registered for biometric sign-in.');
  }
  return new Error(msg || 'Could not complete biometric verification on this device.');
}

export async function registerDeviceBiometric(params: {
  userId: string;
  userName: string;
  userEmail: string;
  rpName?: string;
  existingCredentialIds?: string[];
}): Promise<AdminBiometricCredential> {
  const check = await isPlatformBiometricAvailable();
  if (!check.supported) {
    throw new Error(check.reason || 'Biometrics are not available on this device.');
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);

  const userHandle = new TextEncoder().encode(params.userId.slice(0, 64));
  const rpId = window.location.hostname;

  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: params.rpName || 'Savouré Admin ERP',
          id: rpId,
        },
        user: {
          id: userHandle,
          name: params.userEmail || params.userName,
          displayName: params.userName,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        excludeCredentials: (params.existingCredentialIds || []).map((id) => ({
          type: 'public-key' as const,
          id: base64UrlToBuffer(id),
        })),
        timeout: 60000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      throw new Error('Biometric registration was cancelled.');
    }

    const id = bufferToBase64Url(credential.rawId);
    const createdAt = new Date().toISOString();
    const record: AdminBiometricCredential = {
      id,
      label: detectDeviceBiometricLabel(),
      rpId,
      createdAt,
      lastUsedAt: createdAt,
    };

    const existingHint = getSavedBiometricHint();
    const nextIds =
      existingHint && existingHint.userId === params.userId
        ? Array.from(new Set([...existingHint.credentialIds, id]))
        : [id];

    saveBiometricHint({
      userId: params.userId,
      name: params.userName,
      email: params.userEmail,
      rpId,
      credentialIds: nextIds,
    });

    return record;
  } catch (err: any) {
    throw mapWebAuthnError(err);
  }
}

export async function verifyDeviceBiometric(hint: BiometricDeviceHint): Promise<string> {
  const check = await isPlatformBiometricAvailable();
  if (!check.supported) {
    throw new Error(check.reason || 'Biometrics are not available on this device.');
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);

  try {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: hint.rpId || window.location.hostname,
        allowCredentials: hint.credentialIds.map((id) => ({
          type: 'public-key' as const,
          id: base64UrlToBuffer(id),
        })),
        userVerification: 'required',
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      throw new Error('Biometric verification was cancelled.');
    }

    return bufferToBase64Url(assertion.rawId);
  } catch (err: any) {
    throw mapWebAuthnError(err);
  }
}
