import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  signInAnonymously as fbSignInAnonymously,
  signInWithEmailAndPassword as fbSignInWithEmailAndPassword,
  createUserWithEmailAndPassword as fbCreateUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut as fbSignOut,
  onAuthStateChanged,
  User as FirebaseUser,
  updateProfile,
} from "firebase/auth";
import {
  initializeFirestore,
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  addDoc,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";

// Initialize Firebase App singleton
export const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize Auth
export const auth = getAuth(app);

// Initialize Firestore with explicit database ID and forced long polling so iframe, Cloud Run proxy, and mobile networks avoid stalled WebChannel streams
function createFirestoreInstance() {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId || undefined
    );
  } catch {
    return firebaseConfig.firestoreDatabaseId
      ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
      : getFirestore(app);
  }
}

export const db = createFirestoreInstance();

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isFirestorePermissionError(error: unknown): boolean {
  if (!error) return false;
  const code = (error as { code?: string })?.code;
  const msg = error instanceof Error ? error.message : String(error);
  return code === "permission-denied" || msg.includes("Missing or insufficient permissions");
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Test connection gracefully with deduplication so React StrictMode and online events never spam probes
let inFlightConnectionCheck: Promise<boolean> | null = null;
let lastConnectionResult: { ok: boolean; at: number } | null = null;

interface RestPreflightResult {
  reachable: boolean;
  status?: number;
  reason?: string;
}

// Fast REST :batchGet preflight (returns HTTP 200 for missing docs, avoiding 404 noise)
// so blocked/unreachable networks skip opening a stalled Listen/channel watch stream on boot.
async function probeFirestoreRestReachability(timeoutMs = 4000): Promise<RestPreflightResult> {
  if (typeof fetch !== "function" || !firebaseConfig.projectId || !firebaseConfig.apiKey) {
    return { reachable: true };
  }
  const databaseId = firebaseConfig.firestoreDatabaseId || "(default)";
  const docName = `projects/${firebaseConfig.projectId}/databases/${databaseId}/documents/test/connection`;
  const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${encodeURIComponent(databaseId)}/documents:batchGet?key=${encodeURIComponent(firebaseConfig.apiKey)}`;

  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documents: [docName] }),
      signal: controller.signal,
    });
    if (res.status === 200 || res.status === 403 || res.status === 404) {
      return { reachable: true, status: res.status };
    }
    return { reachable: false, status: res.status, reason: `HTTP ${res.status}` };
  } catch (error) {
    const isAbort = error instanceof Error && error.name === "AbortError";
    const reason = isAbort ? `timeout (${timeoutMs}ms)` : error instanceof Error ? error.message : String(error);
    return { reachable: false, reason };
  } finally {
    clearTimeout(abortTimer);
  }
}

export async function validateFirestoreConnection(force = false): Promise<boolean> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    lastConnectionResult = { ok: false, at: Date.now() };
    return false;
  }
  if (!force && lastConnectionResult && Date.now() - lastConnectionResult.at < 15000) {
    return lastConnectionResult.ok;
  }
  if (inFlightConnectionCheck) {
    return inFlightConnectionCheck;
  }

  inFlightConnectionCheck = (async () => {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const preflight = await probeFirestoreRestReachability(4000);
      if (!preflight.reachable) {
        console.warn(
          `Firestore REST preflight unreachable (${preflight.reason || preflight.status || "unknown"}), operating in offline fallback until reconnection.`
        );
        lastConnectionResult = { ok: false, at: Date.now() };
        return false;
      }

      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error("Connection timeout")), 12000);
      });
      await Promise.race([
        getDocFromServer(doc(db, "test", "connection")),
        timeoutPromise,
      ]);
      lastConnectionResult = { ok: true, at: Date.now() };
      return true;
    } catch (error) {
      const code = (error as { code?: string })?.code;
      const msg = error instanceof Error ? error.message : String(error);
      if (
        code === "unavailable" ||
        msg.includes("the client is offline") ||
        msg.includes("Could not reach Cloud Firestore backend") ||
        msg.includes("Connection timeout")
      ) {
        console.warn(
          "Firestore REST API reachable, but real-time WebChannel stream delayed/timed out; operating in offline fallback until reconnection."
        );
      } else {
        console.warn("Firestore connection check notice:", msg);
      }
      lastConnectionResult = { ok: false, at: Date.now() };
      return false;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      inFlightConnectionCheck = null;
    }
  })();

  return inFlightConnectionCheck;
}

export type AppUserRole = "public" | "journalist" | "supervisor" | "admin";

export interface UserProfile {
  uid: string;
  email: string | null;
  displayName: string | null;
  firstName?: string | null;
  lastName?: string | null;
  country?: string | null;
  city?: string | null;
  photoURL?: string | null;
  isAnonymous: boolean;
  role: AppUserRole;
  createdAt: string;
  updatedAt: string;
}

export interface StoredCloudMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  date?: string;
  isFactCheck?: boolean;
  source?: string;
  status?: string;
  confidence?: string;
}

export interface StoredCloudConversation {
  id: string;
  userId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredCitizenReport {
  id: string;
  userId?: string;
  claim: string;
  url?: string;
  category: string;
  status: "EN COURS" | "VÉRIFIÉ" | "INFOX / FAUX";
  analysis?: string;
  confirmedElements?: string[];
  unconfirmedElements?: string[];
  sources?: string[];
  createdAt: string;
  authorName?: string;
  verifiedAt?: string;
}

export interface StoredEditorialDraft {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  content: string;
  category: string;
  status: "draft" | "submitted" | "approved" | "published";
  createdAt: string;
  updatedAt: string;
}

export interface UserSyncExtras {
  firstName?: string;
  lastName?: string;
  country?: string;
  city?: string;
  isNewRegistration?: boolean;
  authProvider?: "email" | "google" | "anonymous";
}

// Sync user profile to backend community supervision DB (non-blocking, zero passwords)
export async function syncCommunityUserBackend(
  user: FirebaseUser,
  role: AppUserRole = "public",
  extras?: UserSyncExtras
): Promise<void> {
  if (user.isAnonymous) return;
  try {
    const parts = (user.displayName || "").trim().split(/\s+/).filter(Boolean);
    const firstName = extras?.firstName || parts[0] || "";
    const lastName = extras?.lastName || (parts.length > 1 ? parts.slice(1).join(" ") : "");
    const idToken = await user.getIdToken().catch(() => "");
    await fetch("/api/community/users/sync", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({
        uid: user.uid,
        email: user.email || undefined,
        displayName: user.displayName || [firstName, lastName].filter(Boolean).join(" ") || user.email?.split("@")[0] || "Utilisateur VEENEM",
        firstName: firstName || undefined,
        lastName: lastName || undefined,
        country: extras?.country || undefined,
        city: extras?.city || undefined,
        role,
        isNewRegistration: Boolean(extras?.isNewRegistration),
        authProvider: extras?.authProvider || (user.providerData?.[0]?.providerId === "google.com" ? "google" : "email"),
      }),
    });
  } catch {
    // Non-blocking telemetry/account sync
  }
}

// Sync user profile document in Firestore without blocking UI on slow networks
export async function syncUserProfile(
  user: FirebaseUser,
  defaultRole: AppUserRole = "public",
  extras?: UserSyncExtras
): Promise<UserProfile> {
  const parts = (user.displayName || "").trim().split(/\s+/).filter(Boolean);
  const firstName = extras?.firstName ?? parts[0] ?? null;
  const lastName = extras?.lastName ?? (parts.length > 1 ? parts.slice(1).join(" ") : null);

  const fallbackProfile: UserProfile = {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName || (user.isAnonymous ? "Citoyen Souverain" : "Utilisateur BMT26"),
    firstName,
    lastName,
    country: extras?.country ?? null,
    city: extras?.city ?? null,
    photoURL: user.photoURL,
    isAnonymous: user.isAnonymous,
    role: user.email?.toLowerCase() === "alasslcrking@gmail.com" && user.emailVerified ? "admin" : "public",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  syncCommunityUserBackend(user, defaultRole, extras).catch(() => {});

  try {
    const userRef = doc(db, "users", user.uid);
    const snap = await Promise.race([
      getDoc(userRef),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Firestore profile sync timeout")), 5000)),
    ]);

    if (snap.exists()) {
      const data = snap.data();
      return {
        ...fallbackProfile,
        firstName: data.firstName ?? fallbackProfile.firstName,
        lastName: data.lastName ?? fallbackProfile.lastName,
        country: data.country ?? fallbackProfile.country,
        city: data.city ?? fallbackProfile.city,
        role: (data.role as AppUserRole) || defaultRole,
        createdAt: data.createdAt || fallbackProfile.createdAt,
        updatedAt: new Date().toISOString(),
      };
    }

    setDoc(userRef, fallbackProfile).catch((err) => {
      if (isFirestorePermissionError(err)) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }
    });
    return fallbackProfile;
  } catch (err) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
    }
    return fallbackProfile;
  }
}

// Update user role
export async function updateUserRole(uid: string, role: AppUserRole): Promise<void> {
  const path = `users/${uid}`;
  try {
    const userRef = doc(db, "users", uid);
    await updateDoc(userRef, {
      role,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    throw err;
  }
}

// Auth actions
export async function signInAsGuest(role: AppUserRole = "public"): Promise<UserProfile> {
  const cred = await fbSignInAnonymously(auth);
  return await syncUserProfile(cred.user, role, { authProvider: "anonymous" });
}

export async function signInWithGoogle(role: AppUserRole = "public"): Promise<UserProfile> {
  const provider = new GoogleAuthProvider();
  const cred = await signInWithPopup(auth, provider);
  return await syncUserProfile(cred.user, role, { authProvider: "google" });
}

export async function loginWithEmail(email: string, pass: string): Promise<UserProfile> {
  const cred = await fbSignInWithEmailAndPassword(auth, email, pass);
  return await syncUserProfile(cred.user, "public", { authProvider: "email" });
}

export async function registerWithEmail(
  email: string,
  pass: string,
  displayName: string,
  role: AppUserRole = "public",
  extras?: { firstName?: string; lastName?: string; country?: string; city?: string }
): Promise<UserProfile> {
  const cred = await fbCreateUserWithEmailAndPassword(auth, email, pass);
  if (displayName) {
    await updateProfile(cred.user, { displayName });
  }
  return await syncUserProfile(cred.user, role, {
    ...extras,
    isNewRegistration: true,
    authProvider: "email",
  });
}

export async function logOut(): Promise<void> {
  await fbSignOut(auth);
}

// Firestore real-time subscriptions & persistence
// 1. Citizen reports
export function subscribeToCitizenReports(
  callback: (reports: StoredCitizenReport[]) => void,
  onError?: (error: unknown) => void
) {
  const path = "citizenReports";
  const reportsCol = collection(db, path);
  const q = query(reportsCol, limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: StoredCitizenReport[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        items.push({
          id: docSnap.id,
          claim: data.claim || "",
          url: data.url || "",
          category: data.category || "Sécurité",
          status: data.status || "EN COURS",
          analysis: data.analysis || "",
          confirmedElements: data.confirmedElements || [],
          unconfirmedElements: data.unconfirmedElements || [],
          sources: data.sources || [],
          createdAt: data.createdAt || new Date().toISOString(),
          authorName: data.authorName || "Citoyen",
          verifiedAt: data.verifiedAt,
        });
      });
      // Sort descending by date
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(items);
    },
    (error) => {
      if (isFirestorePermissionError(error)) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
      console.warn("Firestore citizenReports listener notice:", error?.message || error);
      onError?.(error);
    }
  );
}

export async function addCitizenReportToFirestore(
  report: Omit<StoredCitizenReport, "id" | "createdAt">,
  userId?: string
): Promise<string> {
  const path = "citizenReports";
  try {
    const reportsCol = collection(db, path);
    const now = new Date().toISOString();
    const docRef = await addDoc(reportsCol, {
      ...report,
      userId: userId || auth.currentUser?.uid || "anonymous",
      createdAt: now,
    });
    return docRef.id;
  } catch (err) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
    throw err;
  }
}

// 2. Editorial drafts
export function subscribeToEditorialDrafts(
  callback: (drafts: StoredEditorialDraft[]) => void,
  onError?: (error: unknown) => void,
  options?: { isStaff?: boolean }
) {
  if (!auth.currentUser) {
    return () => {};
  }
  const path = "editorialDrafts";
  const draftsCol = collection(db, path);
  const q = options?.isStaff
    ? query(draftsCol, limit(50))
    : query(draftsCol, where("authorId", "==", auth.currentUser.uid), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: StoredEditorialDraft[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        items.push({
          id: docSnap.id,
          authorId: data.authorId || "",
          authorName: data.authorName || "Journaliste BMT26",
          title: data.title || "",
          content: data.content || "",
          category: data.category || "Actualités",
          status: data.status || "draft",
          createdAt: data.createdAt || new Date().toISOString(),
          updatedAt: data.updatedAt || new Date().toISOString(),
        });
      });
      items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      callback(items);
    },
    (error) => {
      if (isFirestorePermissionError(error)) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
      console.warn("Firestore editorialDrafts listener notice:", error?.message || error);
      onError?.(error);
    }
  );
}

export async function saveEditorialDraftToFirestore(
  draft: Omit<StoredEditorialDraft, "id" | "createdAt" | "updatedAt"> & { id?: string }
): Promise<string> {
  const path = draft.id ? `editorialDrafts/${draft.id}` : "editorialDrafts";
  const draftsCol = collection(db, "editorialDrafts");
  const now = new Date().toISOString();

  try {
    if (draft.id) {
      const docRef = doc(db, "editorialDrafts", draft.id);
      await updateDoc(docRef, {
        title: draft.title,
        content: draft.content,
        category: draft.category,
        status: draft.status,
        updatedAt: now,
      });
      return draft.id;
    } else {
      const docRef = await addDoc(draftsCol, {
        ...draft,
        createdAt: now,
        updatedAt: now,
      });
      return docRef.id;
    }
  } catch (err) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, draft.id ? OperationType.UPDATE : OperationType.CREATE, path);
    }
    throw err;
  }
}

// 3. User conversations & messages
export async function saveConversationToFirestore(
  userId: string,
  conversationId: string,
  title: string,
  messages: StoredCloudMessage[]
) {
  if (!userId) return;
  const convPath = `users/${userId}/conversations/${conversationId}`;
  try {
    const convRef = doc(db, "users", userId, "conversations", conversationId);
    const now = new Date().toISOString();
    await setDoc(
      convRef,
      {
        id: conversationId,
        userId,
        title,
        updatedAt: now,
      },
      { merge: true }
    );

    // Save latest message
    if (messages.length > 0) {
      const latest = messages[messages.length - 1];
      const msgRef = doc(db, "users", userId, "conversations", conversationId, "messages", latest.id);
      await setDoc(msgRef, {
        ...latest,
        updatedAt: now,
      });
    }
  } catch (err) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, convPath);
    }
    throw err;
  }
}

export async function updateMessageInFirestore(
  userId: string,
  conversationId: string,
  messageId: string,
  newContent: string
) {
  if (!userId || !conversationId || !messageId) return;
  const msgPath = `users/${userId}/conversations/${conversationId}/messages/${messageId}`;
  try {
    const msgRef = doc(db, "users", userId, "conversations", conversationId, "messages", messageId);
    const now = new Date().toISOString();
    await updateDoc(msgRef, {
      content: newContent,
      editedAt: now,
      isEdited: true,
      updatedAt: now,
    });
  } catch (err) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, msgPath);
    }
    console.warn("Firestore update message notice:", err);
  }
}
