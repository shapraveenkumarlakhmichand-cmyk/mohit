import { AuthSession } from '../types/erp';

const SESSION_KEY = 'vyapardesk_auth_session_v1';
const CREDENTIALS_KEY = 'vyapardesk_owner_credentials_v1';

// 60 minutes (1 hour) in milliseconds
export const INACTIVITY_TIMEOUT_MS = 60 * 60 * 1000;

export const DEMO_CREDENTIALS = {
  username: 'admin',
  password: '1234',
} as const;

export interface StoredCredentials {
  username: string;
  password: string;
  isCustom: boolean;
  updatedAt?: string;
}

export interface LoginResult {
  success: boolean;
  session?: AuthSession;
  error?: string;
}

export interface UpdateCredentialsInput {
  currentPassword: string;
  newUsername: string;
  newPassword: string;
  confirmPassword: string;
}

export interface UpdateCredentialsResult {
  success: boolean;
  error?: string;
  username?: string;
}

export function getStoredCredentials(): StoredCredentials {
  try {
    const raw = window.localStorage.getItem(CREDENTIALS_KEY);
    if (!raw) {
      return {
        username: DEMO_CREDENTIALS.username,
        password: DEMO_CREDENTIALS.password,
        isCustom: false,
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredCredentials>;
    if (parsed.username && parsed.password) {
      return {
        username: parsed.username,
        password: parsed.password,
        isCustom: Boolean(parsed.isCustom),
        updatedAt: parsed.updatedAt,
      };
    }
  } catch {
    // Fallback to default demo credentials if storage read fails
  }
  return {
    username: DEMO_CREDENTIALS.username,
    password: DEMO_CREDENTIALS.password,
    isCustom: false,
  };
}

export function updateOwnerCredentials(input: UpdateCredentialsInput): UpdateCredentialsResult {
  const currentPassword = input.currentPassword;
  const newUsername = input.newUsername.trim();
  const newPassword = input.newPassword;
  const confirmPassword = input.confirmPassword;

  if (!currentPassword || !newUsername || !newPassword || !confirmPassword) {
    return {
      success: false,
      error: 'All password and username fields are required.',
    };
  }

  const stored = getStoredCredentials();
  if (currentPassword !== stored.password) {
    return {
      success: false,
      error: 'Current password is incorrect.',
    };
  }

  if (newPassword !== confirmPassword) {
    return {
      success: false,
      error: 'New password and confirm password do not match.',
    };
  }

  const nextCredentials: StoredCredentials = {
    username: newUsername,
    password: newPassword,
    isCustom: true,
    updatedAt: new Date().toISOString(),
  };

  try {
    window.localStorage.setItem(CREDENTIALS_KEY, JSON.stringify(nextCredentials));
    return { success: true, username: newUsername };
  } catch {
    return {
      success: false,
      error: 'Unable to save credentials to local storage.',
    };
  }
}

export function restoreOwnerCredentials(creds: Partial<StoredCredentials>): boolean {
  if (!creds || typeof creds.username !== 'string' || typeof creds.password !== 'string') {
    return false;
  }
  const username = creds.username.trim();
  const password = creds.password;
  if (!username || !password) return false;

  const payload: StoredCredentials = {
    username,
    password,
    isCustom: Boolean(creds.isCustom),
    updatedAt: creds.updatedAt || new Date().toISOString(),
  };

  try {
    window.localStorage.setItem(CREDENTIALS_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Phase 1 local authentication backed by localStorage credentials.
 * Structured as an isolated service so Phase 2 can swap in Firebase Authentication
 * (`signInWithEmailAndPassword` / `onAuthStateChanged`) without modifying UI components.
 */
export function authenticateOwner(identifier: string, password: string): LoginResult {
  const normalizedId = identifier.trim().toLowerCase();

  if (!normalizedId || !password) {
    return {
      success: false,
      error: 'Please enter both Email/Username and Password.',
    };
  }

  const stored = getStoredCredentials();
  const expectedUsername = stored.username.trim().toLowerCase();
  const isUsernameMatch =
    normalizedId === expectedUsername ||
    (!stored.isCustom && normalizedId === 'admin@business.local');
  const isPasswordMatch = password === stored.password;

  if (!isUsernameMatch || !isPasswordMatch) {
    return {
      success: false,
      error: stored.isCustom
        ? 'Invalid username or password. Please use your updated owner credentials.'
        : 'Invalid credentials. Use demo owner login (admin / 1234).',
    };
  }

  const now = Date.now();
  const session: AuthSession = {
    username: stored.username,
    displayName: `Owner (${stored.username})`,
    role: 'owner',
    authProvider: 'local-demo',
    loggedInAt: now,
    lastActivityAt: now,
  };

  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Continue in memory even if storage quota is full
  }

  return { success: true, session };
}

export function getActiveSession(): { session: AuthSession | null; timedOut: boolean } {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return { session: null, timedOut: false };

    const session = JSON.parse(raw) as AuthSession;
    const elapsed = Date.now() - (session.lastActivityAt || session.loggedInAt);

    if (elapsed >= INACTIVITY_TIMEOUT_MS) {
      window.localStorage.removeItem(SESSION_KEY);
      return { session: null, timedOut: true };
    }

    return { session, timedOut: false };
  } catch {
    return { session: null, timedOut: false };
  }
}

export function touchSessionActivity(): void {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return;
    const session = JSON.parse(raw) as AuthSession;
    session.lastActivityAt = Date.now();
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage errors on passive activity touch
  }
}

export function clearOwnerSession(): void {
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function resetOwnerCredentialsToDefault(): void {
  try {
    window.localStorage.removeItem(CREDENTIALS_KEY);
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

