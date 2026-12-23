import { firebaseApiDownload, firebaseApiFetch } from './firebaseBackend';

// Kept for backward compatibility with existing module imports
let onUnauthorizedCallback: (() => void) | null = null;

export function setAuthToken(_token: string | null): void {
  // Session is managed securely by Firebase Authentication
}

export function getAuthToken(): string | null {
  return null;
}

export function setUnauthorizedHandler(cb: () => void): void {
  onUnauthorizedCallback = cb;
}

export async function apiFetch<T = unknown>(url: string, options: RequestInit = {}): Promise<T> {
  try {
    return await firebaseApiFetch<T>(url, options);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('harus masuk terlebih dahulu') && onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
    throw err;
  }
}

export async function apiDownload(url: string, fallbackFilename: string): Promise<void> {
  return firebaseApiDownload(url, fallbackFilename);
}
