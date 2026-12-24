const AGE_STORAGE_KEY = 'signalzero.age_gate.v1';
const AGE_MIN = 3;
const AGE_MAX = 99;
const BLOOD_MIN_AGE = 10;

// SHA-256 hex digest of the owner override passphrase (never stored in plaintext).
// Can be overridden at build time via VITE_OWNER_RESET_HASH if desired.
const DEFAULT_OWNER_HASH = '18dae090c4260f0bfcd0094d5e171cb2caa6327099903e17e17d0ed52308d781';

interface StoredAgeRecord {
  age: number;
  locked: true;
  lockedAt: number;
  sig: string;
}

const listeners = new Set<(age: number | null) => void>();
let cachedAge: number | null = null;
let loaded = false;

function computeSignature(age: number, lockedAt: number): string {
  // Lightweight integrity tag to prevent casual manual edits in localStorage.
  let h = 0x811c9dc5;
  const s = `sz:${age}:${lockedAt}:locked`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function clampAge(age: number): number {
  return Math.max(AGE_MIN, Math.min(AGE_MAX, Math.round(age)));
}

function loadFromStorage(): number | null {
  if (loaded) return cachedAge;
  loaded = true;
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(AGE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAgeRecord>;
    if (
      parsed.locked === true &&
      typeof parsed.age === 'number' &&
      Number.isFinite(parsed.age) &&
      typeof parsed.lockedAt === 'number' &&
      typeof parsed.sig === 'string' &&
      parsed.sig === computeSignature(parsed.age, parsed.lockedAt)
    ) {
      cachedAge = clampAge(parsed.age);
      return cachedAge;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveLockedRecord(age: number): void {
  const safeAge = clampAge(age);
  const lockedAt = Date.now();
  const record: StoredAgeRecord = {
    age: safeAge,
    locked: true,
    lockedAt,
    sig: computeSignature(safeAge, lockedAt),
  };
  cachedAge = safeAge;
  loaded = true;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AGE_STORAGE_KEY, JSON.stringify(record));
    }
  } catch {
    // ignore quota errors
  }
  for (const fn of listeners) fn(cachedAge);
}

export function getStoredAge(): number | null {
  return loadFromStorage();
}

export function isAgeVerified(): boolean {
  return loadFromStorage() !== null;
}

export function isBloodAllowedByAge(): boolean {
  const age = loadFromStorage();
  return age !== null && age >= BLOOD_MIN_AGE;
}

/**
 * Strictly one-time lock: once an age is saved, subsequent calls are rejected
 * and cannot change or overwrite it.
 */
export function lockPlayerAge(age: number): boolean {
  if (isAgeVerified()) return false;
  saveLockedRecord(age);
  return true;
}

export function subscribeAgeGate(fn: (age: number | null) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const data = new TextEncoder().encode(input);
    const hashBuf = await crypto.subtle.digest('SHA-256', data);
    const bytes = new Uint8Array(hashBuf);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }
  return '';
}

function getExpectedOwnerHash(): string {
  const envHash = (import.meta as unknown as { env?: { VITE_OWNER_RESET_HASH?: string } }).env
    ?.VITE_OWNER_RESET_HASH;
  return typeof envHash === 'string' && envHash.length === 64 ? envHash.toLowerCase() : DEFAULT_OWNER_HASH;
}

export async function verifyOwnerCode(code: string): Promise<boolean> {
  const trimmed = code.trim();
  if (!trimmed) return false;
  const digest = await sha256Hex(trimmed);
  if (!digest) return false;
  return digest === getExpectedOwnerHash();
}

/**
 * Owner-only reset: clears the locked age so the age prompt shows again on demand.
 */
export async function ownerResetAge(code: string): Promise<boolean> {
  const ok = await verifyOwnerCode(code);
  if (!ok) return false;
  cachedAge = null;
  loaded = true;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(AGE_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
  for (const fn of listeners) fn(null);
  return true;
}

/**
 * Owner-only override: directly replaces the locked age.
 */
export async function ownerSetAge(age: number, code: string): Promise<boolean> {
  const ok = await verifyOwnerCode(code);
  if (!ok) return false;
  saveLockedRecord(age);
  return true;
}

// Register owner-only console helpers for direct developer access
interface SignalZeroOwnerApi {
  resetAge: (ownerCode: string) => Promise<boolean>;
  setAge: (age: number, ownerCode: string) => Promise<boolean>;
  getAge: () => number | null;
}

if (typeof window !== 'undefined') {
  const api: SignalZeroOwnerApi = {
    resetAge: ownerResetAge,
    setAge: ownerSetAge,
    getAge: getStoredAge,
  };
  (window as unknown as { signalZeroOwner?: SignalZeroOwnerApi }).signalZeroOwner = api;
}

export const AGE_GATE_BOUNDS = { min: AGE_MIN, max: AGE_MAX, bloodMinAge: BLOOD_MIN_AGE } as const;
