import type express from "express";
import {
  getDatabase,
  recordAdminAuditLog,
  type StoredAppUser,
  type CommunityFollower,
  type CollaboratorApplication,
  type AdminCommunityNotification,
  type PushSubscriptionItem,
} from "./db.ts";

// ==========================================
// ESPACE DE SUPERVISION DE LA COMMUNAUTÉ VEENEM
// Real-time SSE stream + Real DB persistence
// Zero mock data, zero password exposure
// ==========================================

const communityAdminClients = new Set<express.Response>();

export function registerCommunityAdminSseClient(res: express.Response): () => void {
  communityAdminClients.add(res);
  return () => {
    communityAdminClients.delete(res);
  };
}

export function broadcastCommunityEvent(payload: {
  eventType:
    | "new_user"
    | "user_login"
    | "user_status"
    | "new_follower"
    | "unsubscribed"
    | "new_collaborator"
    | "collaborator_reviewed"
    | "notifications_read";
  notification?: AdminCommunityNotification;
  timestamp?: string;
}) {
  const data = JSON.stringify({
    type: "community_update",
    ...payload,
    timestamp: payload.timestamp || new Date().toISOString(),
  });
  for (const client of communityAdminClients) {
    if (!client.writableEnded && !client.writableFinished) {
      try {
        client.write(`data: ${data}\n\n`);
        if (typeof (client as any).flush === "function") {
          (client as any).flush();
        }
      } catch {
        communityAdminClients.delete(client);
      }
    } else {
      communityAdminClients.delete(client);
    }
  }
}

function sanitizePublicUser(u: StoredAppUser, index: number) {
  const parts = (u.displayName || "").trim().split(/\s+/).filter(Boolean);
  const firstName = u.firstName || parts[0] || "Utilisateur";
  const lastName = u.lastName ?? (parts.length > 1 ? parts.slice(1).join(" ") : "");
  const matricule = u.matricule || `VNM-${new Date(u.createdAt || Date.now()).getFullYear()}-${String(index + 1).padStart(4, "0")}`;

  return {
    id: u.id,
    matricule,
    firstName,
    lastName,
    displayName: u.displayName || [firstName, lastName].filter(Boolean).join(" "),
    email: u.email || null,
    country: u.country || null,
    city: u.city || null,
    role: u.role,
    status: u.status || "active",
    createdAt: u.createdAt,
    lastActivityAt: u.lastActivityAt || u.lastLoginAt || u.updatedAt || u.createdAt,
    lastLoginAt: u.lastLoginAt || null,
    loginCount: typeof u.loginCount === "number" ? u.loginCount : 1,
    authProvider: u.authProvider || "email",
    isPrincipalAdmin: Boolean(u.isPrincipalAdmin || u.email?.toLowerCase() === "alasslcrking@gmail.com"),
  };
}

function generateNextMatricule(users: StoredAppUser[]): string {
  const year = new Date().getFullYear();
  let maxNum = 0;
  for (const u of users) {
    if (u.matricule) {
      const m = u.matricule.match(/VNM-\d{4}-(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
  }
  const nextNum = Math.max(maxNum + 1, users.length + 1);
  return `VNM-${year}-${String(nextNum).padStart(4, "0")}`;
}

async function createAndBroadcastNotification(
  db: any,
  notifData: Omit<AdminCommunityNotification, "id" | "createdAt" | "isRead">,
  eventType: "new_user" | "new_follower" | "unsubscribed" | "new_collaborator"
): Promise<AdminCommunityNotification> {
  if (!db.data.adminCommunityNotifications) {
    db.data.adminCommunityNotifications = [];
  }
  const notif: AdminCommunityNotification = {
    id: `cnotif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    ...notifData,
    createdAt: new Date().toISOString(),
    isRead: false,
  };
  db.data.adminCommunityNotifications.unshift(notif);
  if (db.data.adminCommunityNotifications.length > 300) {
    db.data.adminCommunityNotifications = db.data.adminCommunityNotifications.slice(0, 300);
  }
  await db.write();

  broadcastCommunityEvent({
    eventType,
    notification: notif,
  });

  return notif;
}

export async function syncCommunityUserAccount(payload: {
  uid: string;
  email?: string;
  displayName?: string;
  firstName?: string;
  lastName?: string;
  country?: string;
  city?: string;
  role?: string;
  isNewRegistration?: boolean;
  authProvider?: "email" | "google" | "anonymous";
  verifiedEmail?: string;
  verifiedUid?: string;
}) {
  const db = await getDatabase();
  if (!db.data.users) db.data.users = [];

  const cleanUid = String(payload.verifiedUid || payload.uid || "").trim();
  const cleanEmail = (payload.verifiedEmail || payload.email || "").trim().toLowerCase();
  const isVerifiedIdentity = Boolean(payload.verifiedUid && payload.verifiedEmail);
  if (!cleanUid && !cleanEmail) {
    throw new Error("Identifiant utilisateur requis.");
  }

  const now = new Date().toISOString();
  const existingIdx = db.data.users.findIndex(
    (u: StoredAppUser) =>
      (cleanUid && u.id === cleanUid) ||
      (cleanEmail && u.email && u.email.toLowerCase() === cleanEmail)
  );

  // Never grant privileged roles from untrusted client payload without verified Firebase token
  const isPrincipal = isVerifiedIdentity && cleanEmail === "alasslcrking@gmail.com";
  const mappedRole = isPrincipal
    ? "principal_admin"
    : "user";

  if (existingIdx >= 0) {
    const existing = db.data.users[existingIdx];
    const existingRole = String(existing.role || "user").toLowerCase();
    const isProtectedAccount = ["principal_admin", "admin", "moderator", "supervisor", "journalist"].includes(existingRole);
    if (isProtectedAccount && !isVerifiedIdentity) {
      throw new Error("Authentification vérifiée requise pour synchroniser un compte privilégié.");
    }
    if (!existing.matricule) {
      existing.matricule = generateNextMatricule(db.data.users);
    }
    if (cleanEmail && !existing.email) existing.email = cleanEmail;
    if (payload.displayName?.trim()) existing.displayName = payload.displayName.trim();
    if (payload.firstName?.trim()) existing.firstName = payload.firstName.trim();
    if (payload.lastName?.trim()) existing.lastName = payload.lastName.trim();
    if (payload.country?.trim()) existing.country = payload.country.trim();
    if (payload.city?.trim()) existing.city = payload.city.trim();
    if (payload.authProvider) existing.authProvider = payload.authProvider;

    existing.lastActivityAt = now;
    // Increment login count if last login was > 5 minutes ago or explicitly new login
    const lastLoginMs = existing.lastLoginAt ? new Date(existing.lastLoginAt).getTime() : 0;
    if (Date.now() - lastLoginMs > 5 * 60 * 1000) {
      existing.loginCount = (existing.loginCount || 0) + 1;
      existing.lastLoginAt = now;
    }
    existing.updatedAt = now;
    await db.write();

    broadcastCommunityEvent({ eventType: "user_login" });
    return { isNew: false, user: sanitizePublicUser(existing, existingIdx) };
  }

  const displayName =
    payload.displayName?.trim() ||
    [payload.firstName, payload.lastName].filter(Boolean).join(" ") ||
    (cleanEmail ? cleanEmail.split("@")[0] : "Membre VEENEM");
  const parts = displayName.split(/\s+/).filter(Boolean);

  const newUser: StoredAppUser = {
    id: cleanUid || `usr_${Date.now()}`,
    matricule: generateNextMatricule(db.data.users),
    email: cleanEmail,
    displayName,
    firstName: payload.firstName?.trim() || parts[0] || displayName,
    lastName: payload.lastName?.trim() || (parts.length > 1 ? parts.slice(1).join(" ") : ""),
    country: payload.country?.trim() || undefined,
    city: payload.city?.trim() || undefined,
    role: mappedRole as any,
    permissions:
      mappedRole === "principal_admin"
        ? [
            "view_dashboard",
            "view_users",
            "manage_users",
            "manage_admins",
            "send_alerts",
            "publish_broadcast",
            "manage_maintenance",
            "view_audit_logs",
            "manage_settings",
          ]
        : [],
    status: "active",
    lastLoginAt: now,
    lastActivityAt: now,
    loginCount: 1,
    authProvider: payload.authProvider || "email",
    createdAt: now,
    updatedAt: now,
    isPrincipalAdmin: isPrincipal,
  };

  db.data.users.unshift(newUser);
  await db.write();

  await createAndBroadcastNotification(
    db,
    {
      type: "new_user",
      title: "Nouvelle inscription sur VEENEM",
      message: `${newUser.displayName} (${newUser.matricule}) vient de créer un compte${newUser.country ? ` depuis ${newUser.country}` : ""}.`,
      actorName: newUser.displayName,
      actorEmail: newUser.email || undefined,
      country: newUser.country,
      relatedId: newUser.id,
    },
    "new_user"
  );

  return { isNew: true, user: sanitizePublicUser(newUser, 0) };
}

export async function updateCommunityUserActivity(uid: string) {
  if (!uid) return;
  const db = await getDatabase();
  const user = (db.data.users || []).find((u: StoredAppUser) => u.id === uid);
  if (user) {
    user.lastActivityAt = new Date().toISOString();
    await db.write();
  }
}

export async function followVeenem(payload: {
  userId?: string;
  name?: string;
  email?: string;
  country?: string;
  city?: string;
  source?: "web" | "pwa" | "push" | "account";
  channels?: string[];
}) {
  const db = await getDatabase();
  if (!db.data.communityFollowers) db.data.communityFollowers = [];

  const cleanEmail = payload.email ? String(payload.email).trim().toLowerCase() : "";
  const cleanUserId = payload.userId ? String(payload.userId).trim() : "";
  const cleanName = String(payload.name || "").trim() || (cleanEmail ? cleanEmail.split("@")[0] : "Abonné VEENEM");
  const now = new Date().toISOString();

  const existing = db.data.communityFollowers.find(
    (f: CommunityFollower) =>
      (cleanEmail && f.email && f.email.toLowerCase() === cleanEmail) ||
      (cleanUserId && f.userId && f.userId === cleanUserId)
  );

  if (existing) {
    const wasUnsubscribed = existing.status === "unsubscribed";
    existing.name = cleanName || existing.name;
    if (cleanEmail) existing.email = cleanEmail;
    if (payload.country?.trim()) existing.country = payload.country.trim();
    if (payload.city?.trim()) existing.city = payload.city.trim();
    if (Array.isArray(payload.channels) && payload.channels.length > 0) {
      existing.channels = payload.channels;
    }
    existing.status = "active";
    if (wasUnsubscribed) {
      existing.subscribedAt = now;
      delete existing.unsubscribedAt;
    }
    existing.updatedAt = now;
    await db.write();

    if (wasUnsubscribed) {
      await createAndBroadcastNotification(
        db,
        {
          type: "new_follower",
          title: "Réabonnement à VEENEM",
          message: `${existing.name} suit de nouveau VEENEM — BlocMonde TV 26.`,
          actorName: existing.name,
          actorEmail: existing.email,
          country: existing.country,
          relatedId: existing.id,
        },
        "new_follower"
      );
    } else {
      broadcastCommunityEvent({ eventType: "new_follower" });
    }

    return { follower: existing, isNew: wasUnsubscribed };
  }

  const follower: CommunityFollower = {
    id: `flw_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    userId: cleanUserId || undefined,
    name: cleanName,
    email: cleanEmail || undefined,
    country: payload.country?.trim() || undefined,
    city: payload.city?.trim() || undefined,
    source: payload.source || "web",
    channels: Array.isArray(payload.channels) && payload.channels.length > 0 ? payload.channels : ["actualites", "alertes"],
    status: "active",
    subscribedAt: now,
    updatedAt: now,
  };

  db.data.communityFollowers.unshift(follower);
  await db.write();

  await createAndBroadcastNotification(
    db,
    {
      type: "new_follower",
      title: "Nouvel abonné VEENEM",
      message: `${follower.name} suit désormais VEENEM${follower.country ? ` (${follower.country})` : ""}.`,
      actorName: follower.name,
      actorEmail: follower.email,
      country: follower.country,
      relatedId: follower.id,
    },
    "new_follower"
  );

  return { follower, isNew: true };
}

export async function unfollowVeenem(payload: { id?: string; email?: string; userId?: string }) {
  const db = await getDatabase();
  if (!db.data.communityFollowers) return null;

  const cleanEmail = payload.email ? String(payload.email).trim().toLowerCase() : "";
  const target = db.data.communityFollowers.find(
    (f: CommunityFollower) =>
      (payload.id && f.id === payload.id) ||
      (cleanEmail && f.email && f.email.toLowerCase() === cleanEmail) ||
      (payload.userId && f.userId === payload.userId)
  );

  if (!target) return null;

  const now = new Date().toISOString();
  target.status = "unsubscribed";
  target.unsubscribedAt = now;
  target.updatedAt = now;
  await db.write();

  await createAndBroadcastNotification(
    db,
    {
      type: "unsubscribed",
      title: "Désabonnement enregistré",
      message: `${target.name} s'est désabonné des suivis VEENEM.`,
      actorName: target.name,
      actorEmail: target.email,
      country: target.country,
      relatedId: target.id,
    },
    "unsubscribed"
  );

  return target;
}

export async function submitCollaboratorApplication(payload: {
  userId?: string;
  firstName: string;
  lastName: string;
  country: string;
  skillDomain: string;
  desiredRole: string;
  email?: string;
  phone?: string;
  organization?: string;
  motivation?: string;
}) {
  const db = await getDatabase();
  if (!db.data.collaboratorApplications) db.data.collaboratorApplications = [];

  const firstName = String(payload.firstName || "").trim();
  const lastName = String(payload.lastName || "").trim();
  const country = String(payload.country || "").trim();
  const skillDomain = String(payload.skillDomain || "").trim();
  const desiredRole = String(payload.desiredRole || "").trim();

  if (!firstName || !lastName || !country || !skillDomain || !desiredRole) {
    throw new Error("Nom, prénom, pays, domaine de compétence et fonction souhaitée sont obligatoires.");
  }

  const now = new Date().toISOString();
  const fullName = `${firstName} ${lastName}`.trim();

  const application: CollaboratorApplication = {
    id: `collab_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    userId: payload.userId || undefined,
    firstName,
    lastName,
    fullName,
    country,
    skillDomain,
    desiredRole,
    email: payload.email?.trim() || undefined,
    phone: payload.phone?.trim() || undefined,
    organization: payload.organization?.trim() || undefined,
    motivation: payload.motivation?.trim() || undefined,
    status: "pending",
    appliedAt: now,
  };

  db.data.collaboratorApplications.unshift(application);
  await db.write();

  await createAndBroadcastNotification(
    db,
    {
      type: "new_collaborator",
      title: "Nouvelle candidature Collaborateur / Partenaire",
      message: `${fullName} (${country}) propose sa collaboration : ${desiredRole} — ${skillDomain}.`,
      actorName: fullName,
      actorEmail: application.email,
      country,
      relatedId: application.id,
    },
    "new_collaborator"
  );

  return application;
}

export async function reviewCollaboratorApplication(
  id: string,
  decision: "accepted" | "rejected" | "pending",
  actorEmail: string,
  adminNotes?: string
): Promise<CollaboratorApplication | null> {
  const db = await getDatabase();
  if (!db.data.collaboratorApplications) return null;

  const appItem = db.data.collaboratorApplications.find((c: CollaboratorApplication) => c.id === id);
  if (!appItem) return null;

  appItem.status = decision;
  appItem.reviewedAt = new Date().toISOString();
  appItem.reviewedBy = actorEmail;
  if (adminNotes !== undefined) {
    appItem.adminNotes = adminNotes;
  }

  await recordAdminAuditLog({
    adminId: "admin_principal",
    adminEmail: actorEmail,
    action: decision === "accepted" ? "collaborator_accepted" : decision === "rejected" ? "collaborator_rejected" : "collaborator_pending",
    target: appItem.fullName,
    details: `Candidature ${appItem.fullName} (${appItem.desiredRole}) passée au statut ${decision}`,
    result: "success",
  });

  await db.write();
  broadcastCommunityEvent({ eventType: "collaborator_reviewed" });
  return appItem;
}

export async function markCommunityNotificationsRead(id?: string): Promise<number> {
  const db = await getDatabase();
  if (!db.data.adminCommunityNotifications) return 0;

  const now = new Date().toISOString();
  let updated = 0;
  for (const n of db.data.adminCommunityNotifications as AdminCommunityNotification[]) {
    if (!n.isRead && (!id || n.id === id)) {
      n.isRead = true;
      n.readAt = now;
      updated++;
    }
  }
  if (updated > 0) {
    await db.write();
    broadcastCommunityEvent({ eventType: "notifications_read" });
  }
  return updated;
}

export async function getCommunitySupervisionOverview() {
  const db = await getDatabase();
  const rawUsers: StoredAppUser[] = db.data.users || [];
  const rawFollowers: CommunityFollower[] = db.data.communityFollowers || [];
  const rawPushSubs: PushSubscriptionItem[] = db.data.pushSubscriptions || [];
  const rawCollabs: CollaboratorApplication[] = db.data.collaboratorApplications || [];
  const notifications: AdminCommunityNotification[] = db.data.adminCommunityNotifications || [];

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const sevenDaysAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  const users = rawUsers.map((u, idx) => sanitizePublicUser(u, idx));

  const newToday = users.filter((u) => new Date(u.createdAt).getTime() >= startOfToday).length;
  const newThisWeek = users.filter((u) => new Date(u.createdAt).getTime() >= sevenDaysAgo).length;
  const newThisMonth = users.filter((u) => new Date(u.createdAt).getTime() >= startOfMonth).length;
  const activeUsers = users.filter((u) => u.status === "active").length;
  const suspendedUsers = users.filter((u) => u.status === "suspended").length;
  const deletedUsers = users.filter((u) => u.status === "deleted").length;

  const activeFollowers = rawFollowers.filter((f) => f.status === "active");
  const unsubscribedFollowers = rawFollowers.filter((f) => f.status === "unsubscribed");
  const newFollowersToday = activeFollowers.filter((f) => new Date(f.subscribedAt).getTime() >= startOfToday).length;
  const newFollowersThisWeek = activeFollowers.filter((f) => new Date(f.subscribedAt).getTime() >= sevenDaysAgo).length;

  const collaboratorsPending = rawCollabs.filter((c) => c.status === "pending").length;
  const collaboratorsAccepted = rawCollabs.filter((c) => c.status === "accepted").length;
  const collaboratorsRejected = rawCollabs.filter((c) => c.status === "rejected").length;

  // Évolution quotidienne réelle sur les 14 derniers jours
  const dailyEvolution: Array<{ date: string; label: string; users: number; followers: number; collaborators: number }> = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const dayStart = d.getTime();
    const dayEnd = dayStart + 24 * 60 * 60 * 1000;
    const isoDay = d.toISOString().split("T")[0];
    const label = d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });

    dailyEvolution.push({
      date: isoDay,
      label,
      users: users.filter((u) => {
        const t = new Date(u.createdAt).getTime();
        return t >= dayStart && t < dayEnd;
      }).length,
      followers: rawFollowers.filter((f) => {
        const t = new Date(f.subscribedAt).getTime();
        return t >= dayStart && t < dayEnd;
      }).length,
      collaborators: rawCollabs.filter((c) => {
        const t = new Date(c.appliedAt).getTime();
        return t >= dayStart && t < dayEnd;
      }).length,
    });
  }

  // Évolution mensuelle réelle sur les 6 derniers mois
  const monthlyEvolution: Array<{ month: string; label: string; users: number; followers: number; collaborators: number }> = [];
  for (let i = 5; i >= 0; i--) {
    const mDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const mNext = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    const mStart = mDate.getTime();
    const mEnd = mNext.getTime();
    const label = mDate.toLocaleDateString("fr-FR", { month: "short", year: "2-digit" });

    monthlyEvolution.push({
      month: `${mDate.getFullYear()}-${String(mDate.getMonth() + 1).padStart(2, "0")}`,
      label,
      users: users.filter((u) => {
        const t = new Date(u.createdAt).getTime();
        return t >= mStart && t < mEnd;
      }).length,
      followers: rawFollowers.filter((f) => {
        const t = new Date(f.subscribedAt).getTime();
        return t >= mStart && t < mEnd;
      }).length,
      collaborators: rawCollabs.filter((c) => {
        const t = new Date(c.appliedAt).getTime();
        return t >= mStart && t < mEnd;
      }).length,
    });
  }

  return {
    stats: {
      totalUsers: users.length,
      newToday,
      newThisWeek,
      newThisMonth,
      activeUsers,
      suspendedUsers,
      deletedUsers,
      followersActive: activeFollowers.length,
      followersTotalAll: rawFollowers.length,
      followersNewToday: newFollowersToday,
      followersNewThisWeek: newFollowersThisWeek,
      followersUnsubscribed: unsubscribedFollowers.length,
      pushSubscribersCount: rawPushSubs.length,
      collaboratorsTotal: rawCollabs.length,
      collaboratorsPending,
      collaboratorsAccepted,
      collaboratorsRejected,
      unreadNotificationsCount: notifications.filter((n) => !n.isRead).length,
      dailyEvolution,
      monthlyEvolution,
      generatedAt: now.toISOString(),
    },
    users,
    followers: rawFollowers,
    pushSubscribersCount: rawPushSubs.length,
    collaborators: rawCollabs,
    notifications: notifications.slice(0, 80),
  };
}
