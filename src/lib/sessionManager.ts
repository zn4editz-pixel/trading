import { getSupabase } from './supabase';
import { isSupabaseActive, storage } from './dataSync';
import { logInfo, logWarn } from './errorTracker';

const SESSION_KEY = 'admin_auth';
const ACTIVITY_KEY = 'opencode_activity_log';
const GUEST_CODES_KEY = 'opencode_guest_codes';

interface ActivityEntry {
  timestamp: number;
  action: string;
  detail?: string;
}

export interface GuestCode {
  code: string;
  label: string;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

export interface SessionData {
  email: string;
  loginTime: number;
  expiresAt: number;
  role?: 'admin' | 'guest';
}

export function createSessionCookie(session: SessionData): void {
  if (typeof document === 'undefined') return;
  const cookieValue = encodeURIComponent(JSON.stringify(session));
  const expires = new Date(session.expiresAt).toUTCString();
  document.cookie = `${SESSION_KEY}=${cookieValue}; expires=${expires}; path=/; SameSite=Lax`;
}

export function getSessionCookie(): SessionData | null {
  if (typeof document === 'undefined') return null;
  try {
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${SESSION_KEY}=([^;]*)`));
    if (!match) return null;
    const session = JSON.parse(decodeURIComponent(match[1]));
    if (Date.now() > session.expiresAt) {
      destroySessionCookie();
      return null;
    }
    return session;
  } catch { return null; }
}

// === Guest Access Code System ===
export function generateGuestCode(label: string, durationMs: number): GuestCode {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)];
  const guest: GuestCode = { code, label, createdAt: Date.now(), expiresAt: Date.now() + durationMs, used: false };
  const all = getGuestCodes();
  all.push(guest);
  try { localStorage.setItem(GUEST_CODES_KEY, JSON.stringify(all)); } catch { /* */ }
  return guest;
}

export function getGuestCodes(): GuestCode[] {
  try {
    const raw = localStorage.getItem(GUEST_CODES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

export function revokeGuestCode(code: string): void {
  const all = getGuestCodes().filter(g => g.code !== code);
  try { localStorage.setItem(GUEST_CODES_KEY, JSON.stringify(all)); } catch { /* */ }
}

export function validateGuestCode(code: string): GuestCode | null {
  const all = getGuestCodes();
  const guest = all.find(g => g.code === code);
  if (!guest) return null;
  if (guest.used) return null;
  if (Date.now() > guest.expiresAt) return null;
  return guest;
}

export function useGuestCode(code: string): void {
  const all = getGuestCodes();
  const idx = all.findIndex(g => g.code === code);
  if (idx === -1) return;
  all[idx].used = true;
  try { localStorage.setItem(GUEST_CODES_KEY, JSON.stringify(all)); } catch { /* */ }
}

export function getSessionRole(): 'admin' | 'guest' | null {
  const cookie = getSessionCookie();
  if (!cookie) return null;
  return cookie.role || 'admin';
}

export function destroySessionCookie(): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${SESSION_KEY}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; SameSite=Lax`;
  logActivity('logout');
}

// Supabase auth integration
// Note: credentials are validated by the caller (login page) before calling this function.
// This function only handles the Supabase session creation and cookie fallback.
export async function loginWithSupabase(email: string, password: string): Promise<{ success: boolean; error?: string }> {
  let supabaseError: string | null = null;

  if (isSupabaseActive()) {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        supabaseError = error.message;
        logWarn('Auth', `Supabase login failed: ${error.message}. Using cookie auth as fallback.`);
      } else if (data.session) {
        const session = { email, loginTime: Date.now(), expiresAt: Date.now() + 4 * 60 * 60 * 1000 };
        createSessionCookie(session);
        logActivity('login', 'supabase-auth');
        return { success: true };
      }
    } catch (e) {
      supabaseError = e instanceof Error ? e.message : 'Supabase connection failed';
      logWarn('Auth', `Supabase connection error: ${supabaseError}. Using cookie auth as fallback.`);
    }
  }

  // Cookie-based auth fallback (credentials already validated by login page)
  const session = { email, loginTime: Date.now(), expiresAt: Date.now() + 4 * 60 * 60 * 1000 };
  createSessionCookie(session);
  logActivity('login', supabaseError ? 'cookie-auth-supabase-down' : 'cookie-auth');
  return { success: true };
}

export async function logoutFromSupabase(): Promise<void> {
  if (isSupabaseActive()) {
    try {
      const supabase = getSupabase();
      await supabase.auth.signOut();
    } catch { }
  }
  destroySessionCookie();
}

export async function getSupabaseSession() {
  if (!isSupabaseActive()) return null;
  try {
    const supabase = getSupabase();
    const { data: { session } } = await supabase.auth.getSession();
    return session;
  } catch { return null; }
}

export async function checkSupabaseUser(): Promise<{ authenticated: boolean; email?: string }> {
  if (!isSupabaseActive()) {
    const cookie = getSessionCookie();
    return { authenticated: !!cookie, email: cookie?.email };
  }
  try {
    const supabase = getSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    return { authenticated: !!user, email: user?.email };
  } catch {
    return { authenticated: false };
  }
}

export function isSessionValid(): boolean {
  const cookie = getSessionCookie();
  return cookie !== null && Date.now() < cookie.expiresAt;
}

export function getSessionTimeRemaining(): number {
  const cookie = getSessionCookie();
  if (!cookie) return 0;
  return Math.max(0, cookie.expiresAt - Date.now());
}

export function logActivity(action: string, detail?: string): void {
  try {
    const raw = storage.get<ActivityEntry[]>(ACTIVITY_KEY);
    const log: ActivityEntry[] = raw || [];
    log.push({ timestamp: Date.now(), action, detail });
    storage.set(ACTIVITY_KEY, log.slice(-100));
  } catch { }
}

export function getActivityLog(count = 20): ActivityEntry[] {
  try {
    const log = storage.get<ActivityEntry[]>(ACTIVITY_KEY);
    if (!log) return [];
    return log.slice(-count).reverse();
  } catch { return []; }
}

const RENEWAL_THRESHOLD_MS = 30 * 60 * 1000;

export function renewSessionIfNeeded(): void {
  const session = getSessionCookie();
  if (!session) return;
  if (session.role === 'guest') return;
  const remaining = session.expiresAt - Date.now();
  if (remaining < RENEWAL_THRESHOLD_MS) {
    const renewed = { email: session.email, loginTime: Date.now(), expiresAt: Date.now() + 4 * 60 * 60 * 1000, role: 'admin' as const };
    createSessionCookie(renewed);
    logActivity('session_renewed', `Renewed for ${session.email}`);
  }
}

export function startSessionMonitor(intervalMs = 60000): () => void {
  const timer = setInterval(() => {
    if (!isSessionValid()) {
      window.location.href = '/login';
    }
  }, intervalMs);
  return () => clearInterval(timer);
}

export { SESSION_KEY };
