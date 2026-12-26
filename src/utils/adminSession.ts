// In-memory session store for verified admin/staff Bearer credentials (never persisted to localStorage or sessionStorage)

let inMemoryAdminToken: string | null = null;
let inMemoryFirebaseIdToken: string | null = null;
let adminUnlockedState = false;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  });
}

// Purge any legacy client storage keys if present from previous versions
export function purgeLegacyAdminStorage() {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem("bmt26_admin_token");
    sessionStorage.removeItem("bmt26_admin_auth");
    sessionStorage.removeItem("admin_session");
    localStorage.removeItem("bmt26_admin_token");
    localStorage.removeItem("bmt26_admin_auth");
    localStorage.removeItem("admin_session");
  } catch {
    // Ignore storage errors
  }
}

purgeLegacyAdminStorage();

export function setInMemoryAdminSession(token: string | null) {
  inMemoryAdminToken = token && token.trim() ? token.trim() : null;
  adminUnlockedState = Boolean(inMemoryAdminToken);
  purgeLegacyAdminStorage();
  notifyListeners();
}

export function clearInMemoryAdminSession() {
  inMemoryAdminToken = null;
  adminUnlockedState = false;
  purgeLegacyAdminStorage();
  notifyListeners();
}

export function getInMemoryAdminToken(): string | null {
  return inMemoryAdminToken;
}

export function isAdminSessionUnlocked(): boolean {
  return adminUnlockedState && Boolean(inMemoryAdminToken);
}

export function setInMemoryFirebaseIdToken(token: string | null) {
  inMemoryFirebaseIdToken = token && token.trim() ? token.trim() : null;
  notifyListeners();
}

export function getInMemoryFirebaseIdToken(): string | null {
  return inMemoryFirebaseIdToken;
}

export function subscribeAdminSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAdminAuthHeaders(): Record<string, string> {
  const bearer = inMemoryAdminToken || inMemoryFirebaseIdToken;
  return {
    "Content-Type": "application/json",
    "X-Requested-With": "VEENEM-Admin",
    ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
  };
}

export function getStaffAuthHeaders(extra?: { userId?: string }): Record<string, string> {
  const bearer = inMemoryFirebaseIdToken || inMemoryAdminToken;
  return {
    "Content-Type": "application/json",
    "X-Requested-With": "VEENEM-Staff",
    ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    ...(extra?.userId ? { "x-user-id": extra.userId } : {}),
  };
}
