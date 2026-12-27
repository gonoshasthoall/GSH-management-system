// Authenticated API helper using in-memory Bearer tokens only (never persisted to localStorage).
let memoryToken: string | null = null;

// Optional base URL for bundled Android APK (Capacitor) builds pointing at a hosted server.
const API_BASE = ((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  if (!path.startsWith('/')) return path;
  return API_BASE ? `${API_BASE}${path}` : path;
}

export function setMemoryAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getMemoryAuthToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  const response = await fetch(apiUrl(path), {
    ...options,
    credentials: 'same-origin',
    headers,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const data = (await response.json()) as { error?: string };
      if (data?.error) message = data.error;
    } catch {
      // Keep default message
    }
    throw new ApiError(message, response.status);
  }

  return (await response.json()) as T;
}

export async function downloadProtectedCsv(
  type: 'campaigns' | 'payments' | 'appointments' | 'audit' | 'team_leaders'
): Promise<void> {
  const headers = new Headers();
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const res = await fetch(apiUrl(`/api/admin/export?type=${encodeURIComponent(type)}`), {
    headers,
    credentials: 'same-origin',
  });
  if (!res.ok) {
    let msg = `Export failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) msg = data.error;
    } catch {
      // Ignore
    }
    throw new ApiError(msg, res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gsh-${type}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function downloadSourceProjectZip(): Promise<void> {
  const headers = new Headers();
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const res = await fetch(apiUrl('/api/admin/export-source-zip'), {
    headers,
    credentials: 'same-origin',
  });
  if (!res.ok) {
    let msg = `Source ZIP export failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) msg = data.error;
    } catch {
      // Ignore
    }
    throw new ApiError(msg, res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gsh-management-vscode-apk-${new Date().toISOString().slice(0, 10)}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

