import type { AuthUser } from '../types/dickifier';

export interface AuthResponse { token: string; user: AuthUser; expiresAt: string }
let session: AuthResponse | null = null;
let revision = 0;
let refreshFlight: Promise<AuthResponse> | null = null;
const listeners = new Set<(value: AuthResponse | null) => void>();
let channel: BroadcastChannel | null = null;

export function removeLegacySession() {
  try {
    globalThis.localStorage?.removeItem('dickifier_jwt');
    globalThis.localStorage?.removeItem('dickifier_user');
  } catch { /* Storage may be disabled. */ }
}

export function apiMessage(key: string): string {
  let es = false;
  try { es = globalThis.localStorage?.getItem('dickifier_lang') === 'es'; } catch {}
  const messages: Record<string, [string, string]> = {
    '401': ['Session expired. Please sign in again.', 'La sesión ha caducado. Vuelve a iniciar sesión.'],
    '403': ['You do not have permission for this operation.', 'No tienes permisos para esta operación.'],
    '413': ['The model is too large. Reduce its textures before retrying.', 'El modelo es demasiado grande. Reduce las texturas antes de reintentarlo.'],
    '429': ['Too many requests. Wait before trying again.', 'Demasiadas solicitudes. Espera antes de reintentarlo.'],
    network: ['Connection failed. Your local work and session have been kept.', 'Error de conexión. Se conservan tu trabajo local y tu sesión.'],
    geometry: ['Full model geometry is unavailable.', 'La geometría completa del modelo no está disponible.'],
    login: ['Sign in to publish a new model. Your local library is unchanged.', 'Inicia sesión para publicar un modelo nuevo. Tu biblioteca local no cambia.'],
    password: ['New passwords must contain 12–128 characters.', 'Las contraseñas nuevas deben tener entre 12 y 128 caracteres.'],
    request: ['The request could not be completed.', 'No se pudo completar la solicitud.'],
  };
  return (messages[key] ?? messages.request)![es ? 1 : 0];
}

export class ApiError extends Error {
  constructor(readonly status: number, readonly retryAfter: string | null = null) {
    super(apiMessage(String(status)) + (status === 429 && retryAfter ? ` (Retry-After: ${retryAfter})` : ''));
    this.name = 'ApiError';
  }
}

function setSession(value: AuthResponse | null, broadcast = true) {
  session = value;
  revision++;
  removeLegacySession();
  listeners.forEach(listener => listener(value));
  if (broadcast) channel?.postMessage({ type: 'session', session: value });
}

export function subscribeSession(listener: (value: AuthResponse | null) => void) {
  removeLegacySession();
  if (!channel && typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('dickifier-session-v2');
    channel.onmessage = event => {
      if (event.data?.type === 'session') {
        const value = event.data.session;
        if (value === null || validAuth(value)) setSession(value, false);
      }
    };
  }
  listeners.add(listener);
  listener(session);
  return () => listeners.delete(listener);
}

function validAuth(value: unknown): value is AuthResponse {
  const v = value as AuthResponse;
  return !!v && typeof v.token === 'string' && !!v.token && typeof v.user?.id === 'string'
    && typeof v.expiresAt === 'string' && Number.isFinite(Date.parse(v.expiresAt));
}

export async function checkResponse(response: Response): Promise<Response> {
  if (!response.ok) throw new ApiError(response.status, response.headers.get('Retry-After'));
  return response;
}

async function cookieRequest(path: string, body?: unknown): Promise<Response> {
  return checkResponse(await fetch(`/api/dickifier/auth/${path}`, {
    method: 'POST', credentials: 'same-origin',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
}

export async function authenticate(kind: 'login' | 'register', body: { username: string; password: string; email?: string | null }) {
  if (kind === 'register' && (body.password.length < 12 || body.password.length > 128)) throw new Error(apiMessage('password'));
  const data: unknown = await (await cookieRequest(kind, body)).json();
  if (!validAuth(data)) throw new Error(apiMessage('request'));
  setSession(data);
  return data;
}

export function refreshSession(): Promise<AuthResponse> {
  if (refreshFlight) return refreshFlight;
  const startedRevision = revision;
  const refresh = async () => {
    // Another tab may have refreshed while this tab waited for the Web Lock.
    if (revision !== startedRevision && session) return session;
    const requestRevision = revision;
    try {
      const data: unknown = await (await cookieRequest('refresh')).json();
      if (!validAuth(data)) throw new Error(apiMessage('request'));
      if (revision !== requestRevision) {
        if (session) return session;
        throw new ApiError(401);
      }
      setSession(data);
      return data;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && revision === requestRevision) setSession(null);
      throw error;
    }
  };
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  refreshFlight = (locks ? locks.request('dickifier-refresh', refresh) : refresh())
    .finally(() => { refreshFlight = null; });
  return refreshFlight;
}

export async function endSession() {
  // Keep the current session on network errors: revocation has not been confirmed.
  try { await cookieRequest('logout'); }
  catch (error) { if (!(error instanceof ApiError && error.status === 401)) throw error; }
  setSession(null);
}

export async function apiRequest(path: string, init: RequestInit = {}, authenticated = false): Promise<Response> {
  if (!path.startsWith('/api/dickifier/')) throw new Error('Invalid API path');
  const send = () => {
    const headers = new Headers(init.headers);
    headers.delete('Authorization');
    if (session) headers.set('Authorization', `Bearer ${session.token}`);
    return fetch(path, { ...init, headers, credentials: 'same-origin' });
  };
  if (authenticated && !session) await refreshSession();
  if (session && Date.parse(session.expiresAt) <= Date.now() + 10000) await refreshSession();
  const userId = session?.user.id;
  const usedToken = session?.token;
  let response = await send();
  if (response.status === 401 && (authenticated || usedToken)) {
    if (session?.user.id !== userId) throw new ApiError(401);
    if (!session || session.token === usedToken) await refreshSession();
    if (session?.user.id !== userId) throw new ApiError(401);
    const replayToken = session?.token;
    response = await send(); // Exactly one replay; never retry 413/429.
    if (response.status === 401 && session?.token === replayToken) setSession(null);
  }
  return checkResponse(response);
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : error instanceof TypeError ? apiMessage('network')
    : error instanceof Error ? error.message : apiMessage('request');
}
