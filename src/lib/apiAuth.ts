// Lightweight in-memory bearer token holder for authenticated API calls.
// Admin tokens live strictly in JS memory (never written to localStorage or sessionStorage).
let memoryApiToken: string | null = null;

export function setApiAuthToken(token: string | null): void {
  memoryApiToken = token && token.trim() ? token.trim() : null;
}

export function getApiAuthToken(): string | null {
  return memoryApiToken;
}

export function clearApiAuthToken(): void {
  memoryApiToken = null;
}

export function withApiAuthHeaders(headers?: HeadersInit): Headers {
  const merged = new Headers(headers || undefined);
  if (memoryApiToken && !merged.has('Authorization')) {
    merged.set('Authorization', `Bearer ${memoryApiToken}`);
  }
  return merged;
}
