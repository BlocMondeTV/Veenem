import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import webpush from "web-push";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { runGeminiCascade } from "./geminiRetry.ts";
import {
  getDatabase,
  getAutomationState,
  getInternalSecret,
  upsertOAuthConnection,
  removeOAuthConnection,
  listAutomatedCampaigns,
  saveAutomatedCampaign,
  deleteAutomatedCampaign,
  saveDistributionPackagesState,
  purgeExpiredSecurityRecords,
  getVapidKeys,
  saveVapidKeys,
  getDistributionConfig,
  updateDistributionConfig,
  getAdminAuditLogs,
  recordAdminAuditLog,
  getAdminAuthStatus,
  type AutomationOAuthProvider,
  type AutomationOAuthConnection,
  type AutomatedAdCampaign,
  type DistributionStoreKey,
  type StoreDistributionPackage,
  type AutomationDiagnosticCheck,
  type AutomationDiagnosticReport,
} from "./db.ts";
import {
  getCanonicalAppUrl,
  PRIMARY_ANDROID_PACKAGE_ID,
  OFFICIAL_CONTACT_EMAIL,
} from "./publicUrl.ts";
import { getPaymentGatewayConfig } from "./paymentGateway.ts";

function getOfficialAppVersionInfo(): { displayVersion: string; versionCode: number } {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), "shared", "officialVersion.json"), "utf8");
    const parsed = JSON.parse(raw) as { displayVersion?: string; version?: string };
    const displayVersion = (parsed.displayVersion || parsed.version || "2.7.0")
      .replace(/^v/i, "")
      .split("-")[0];
    const [major = 2, minor = 7, patch = 0] = displayVersion.split(".").map((n) => Number(n) || 0);
    return {
      displayVersion,
      versionCode: major * 10000 + minor * 100 + patch,
    };
  } catch {
    return { displayVersion: "2.7.0", versionCode: 20700 };
  }
}

const DATA_ROOT = path.join(process.cwd(), "data");
export const GENERATED_ASSETS_DIR = path.join(DATA_ROOT, "generated-assets");
export const DISTRIBUTION_PACKAGES_DIR = path.join(DATA_ROOT, "distribution-packages");
export const DISTRIBUTION_ASSETS_DIR = path.join(DISTRIBUTION_PACKAGES_DIR, "assets");

function ensureDir(dirPath: string) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function escapeXml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapTextLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = (text || "").trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

export function getAutomationAppBaseUrl(): string {
  const envUrl = (process.env.APP_URL || process.env.PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl;
  }
  return getCanonicalAppUrl();
}

export function getOAuthCallbackUrls(baseUrl = getAutomationAppBaseUrl()) {
  return {
    meta: `${baseUrl}/api/automation/oauth/meta/callback`,
    tiktok: `${baseUrl}/api/automation/oauth/tiktok/callback`,
    google: `${baseUrl}/api/automation/oauth/google/callback`,
    linkedin: `${baseUrl}/api/automation/oauth/linkedin/callback`,
  };
}

function getOAuthAppCredentials(provider: AutomationOAuthProvider): {
  clientId: string;
  clientSecret: string;
  envClientIdName: string;
  envClientSecretName: string;
  configured: boolean;
} {
  switch (provider) {
    case "meta": {
      const clientId = (process.env.META_APP_ID || process.env.FACEBOOK_APP_ID || "").trim();
      const clientSecret = (process.env.META_APP_SECRET || process.env.FACEBOOK_APP_SECRET || "").trim();
      return {
        clientId,
        clientSecret,
        envClientIdName: "META_APP_ID",
        envClientSecretName: "META_APP_SECRET",
        configured: Boolean(clientId && clientSecret),
      };
    }
    case "tiktok": {
      const clientId = (process.env.TIKTOK_CLIENT_KEY || process.env.TIKTOK_APP_ID || "").trim();
      const clientSecret = (process.env.TIKTOK_CLIENT_SECRET || process.env.TIKTOK_APP_SECRET || "").trim();
      return {
        clientId,
        clientSecret,
        envClientIdName: "TIKTOK_CLIENT_KEY",
        envClientSecretName: "TIKTOK_CLIENT_SECRET",
        configured: Boolean(clientId && clientSecret),
      };
    }
    case "google_ads":
    case "youtube":
    case "google_play": {
      const clientId = (process.env.GOOGLE_OAUTH_CLIENT_ID || "").trim();
      const clientSecret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET || "").trim();
      return {
        clientId,
        clientSecret,
        envClientIdName: "GOOGLE_OAUTH_CLIENT_ID",
        envClientSecretName: "GOOGLE_OAUTH_CLIENT_SECRET",
        configured: Boolean(clientId && clientSecret),
      };
    }
    case "linkedin": {
      const clientId = (process.env.LINKEDIN_CLIENT_ID || "").trim();
      const clientSecret = (process.env.LINKEDIN_CLIENT_SECRET || "").trim();
      return {
        clientId,
        clientSecret,
        envClientIdName: "LINKEDIN_CLIENT_ID",
        envClientSecretName: "LINKEDIN_CLIENT_SECRET",
        configured: Boolean(clientId && clientSecret),
      };
    }
  }
}

export async function signOAuthState(payload: {
  provider: AutomationOAuthProvider;
  adminEmail: string;
}): Promise<string> {
  const secret = await getInternalSecret("oauthStateSecret");
  const body = {
    provider: payload.provider,
    adminEmail: payload.adminEmail,
    nonce: crypto.randomBytes(12).toString("hex"),
    exp: Date.now() + 15 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(body), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export async function verifyOAuthState(stateToken: string): Promise<{
  valid: boolean;
  provider?: AutomationOAuthProvider;
  adminEmail?: string;
  error?: string;
}> {
  if (!stateToken || !stateToken.includes(".")) {
    return { valid: false, error: "Paramètre state OAuth invalide." };
  }
  const [encoded, sig] = stateToken.split(".");
  if (!encoded || !sig) {
    return { valid: false, error: "Signature state OAuth manquante." };
  }
  const secret = await getInternalSecret("oauthStateSecret");
  const expectedSig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, error: "Signature state OAuth rejetée." };
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed.exp || Date.now() > Number(parsed.exp)) {
      return { valid: false, error: "Session OAuth expirée. Veuillez relancer la connexion." };
    }
    return {
      valid: true,
      provider: parsed.provider,
      adminEmail: parsed.adminEmail,
    };
  } catch {
    return { valid: false, error: "Contenu state OAuth corrompu." };
  }
}

export async function buildOAuthAuthorizationUrl(
  provider: AutomationOAuthProvider,
  adminEmail: string
): Promise<{
  success: boolean;
  url?: string;
  redirectUri: string;
  oauthAppConfigured: boolean;
  envVariablesNeeded: string[];
  error?: string;
}> {
  const callbacks = getOAuthCallbackUrls();
  const creds = getOAuthAppCredentials(provider);

  const redirectUri =
    provider === "meta"
      ? callbacks.meta
      : provider === "tiktok"
      ? callbacks.tiktok
      : provider === "linkedin"
      ? callbacks.linkedin
      : callbacks.google;

  if (!creds.configured) {
    return {
      success: false,
      redirectUri,
      oauthAppConfigured: false,
      envVariablesNeeded: [creds.envClientIdName, creds.envClientSecretName],
      error: `L'application OAuth officielle (${provider}) attend son autorisation serveur (${creds.envClientIdName} / ${creds.envClientSecretName}).`,
    };
  }

  const state = await signOAuthState({ provider, adminEmail });

  if (provider === "meta") {
    const params = new URLSearchParams({
      client_id: creds.clientId,
      redirect_uri: redirectUri,
      state,
      response_type: "code",
      scope: "pages_manage_posts,pages_read_engagement,ads_management,ads_read,instagram_basic,instagram_content_publish",
    });
    return {
      success: true,
      url: `https://www.facebook.com/v19.0/dialog/oauth?${params.toString()}`,
      redirectUri,
      oauthAppConfigured: true,
      envVariablesNeeded: [],
    };
  }

  if (provider === "tiktok") {
    const params = new URLSearchParams({
      client_key: creds.clientId,
      redirect_uri: redirectUri,
      state,
      response_type: "code",
      scope: "user.info.basic,video.list",
    });
    return {
      success: true,
      url: `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`,
      redirectUri,
      oauthAppConfigured: true,
      envVariablesNeeded: [],
    };
  }

  if (provider === "linkedin") {
    const params = new URLSearchParams({
      response_type: "code",
      client_id: creds.clientId,
      redirect_uri: redirectUri,
      state,
      scope: "openid profile email r_ads rw_ads r_ads_reporting w_member_social",
    });
    return {
      success: true,
      url: `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`,
      redirectUri,
      oauthAppConfigured: true,
      envVariablesNeeded: [],
    };
  }

  // Google OAuth 2.0 (Google Ads, YouTube, Google Play Console)
  const scope =
    provider === "google_ads"
      ? "https://www.googleapis.com/auth/adwords https://www.googleapis.com/auth/userinfo.email"
      : provider === "youtube"
      ? "https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/userinfo.email"
      : "https://www.googleapis.com/auth/androidpublisher https://www.googleapis.com/auth/userinfo.email";

  const params = new URLSearchParams({
    client_id: creds.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return {
    success: true,
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    redirectUri,
    oauthAppConfigured: true,
    envVariablesNeeded: [],
  };
}

export async function handleOAuthProviderCallback(
  providerGroup: "meta" | "tiktok" | "google" | "linkedin",
  query: { code?: string; state?: string; error?: string; error_description?: string }
): Promise<{
  success: boolean;
  provider: AutomationOAuthProvider;
  accountName?: string;
  error?: string;
}> {
  const defaultProvider: AutomationOAuthProvider =
    providerGroup === "google" ? "google_ads" : providerGroup;

  if (query.error) {
    return {
      success: false,
      provider: defaultProvider,
      error: query.error_description || query.error || "Autorisation OAuth refusée.",
    };
  }
  if (!query.code || !query.state) {
    return {
      success: false,
      provider: defaultProvider,
      error: "Code OAuth ou paramètre state manquant.",
    };
  }

  const stateCheck = await verifyOAuthState(query.state);
  if (!stateCheck.valid || !stateCheck.provider) {
    return {
      success: false,
      provider: defaultProvider,
      error: stateCheck.error || "Validation OAuth invalide.",
    };
  }

  const provider = stateCheck.provider;
  const creds = getOAuthAppCredentials(provider);
  const callbacks = getOAuthCallbackUrls();
  const redirectUri =
    provider === "meta"
      ? callbacks.meta
      : provider === "tiktok"
      ? callbacks.tiktok
      : provider === "linkedin"
      ? callbacks.linkedin
      : callbacks.google;

  if (!creds.configured) {
    return {
      success: false,
      provider,
      error: "Configuration OAuth serveur manquante.",
    };
  }

  try {
    if (provider === "meta") {
      const tokenUrl = new URL("https://graph.facebook.com/v19.0/oauth/access_token");
      tokenUrl.searchParams.set("client_id", creds.clientId);
      tokenUrl.searchParams.set("client_secret", creds.clientSecret);
      tokenUrl.searchParams.set("redirect_uri", redirectUri);
      tokenUrl.searchParams.set("code", query.code);

      const tokenRes = await fetch(tokenUrl.toString());
      const tokenJson: any = await tokenRes.json();
      if (!tokenRes.ok || !tokenJson.access_token) {
        throw new Error(tokenJson?.error?.message || "Échec d'échange du jeton Meta.");
      }

      let effectiveAccessToken = tokenJson.access_token as string;
      let effectiveExpiresIn = tokenJson.expires_in ? Number(tokenJson.expires_in) : undefined;

      // Échange officiel vers un jeton longue durée Meta (60 jours)
      try {
        const longUrl = new URL("https://graph.facebook.com/v19.0/oauth/access_token");
        longUrl.searchParams.set("grant_type", "fb_exchange_token");
        longUrl.searchParams.set("client_id", creds.clientId);
        longUrl.searchParams.set("client_secret", creds.clientSecret);
        longUrl.searchParams.set("fb_exchange_token", tokenJson.access_token);
        const longRes = await fetch(longUrl.toString());
        const longJson: any = await longRes.json().catch(() => ({}));
        if (longRes.ok && longJson?.access_token) {
          effectiveAccessToken = longJson.access_token;
          if (longJson.expires_in) effectiveExpiresIn = Number(longJson.expires_in);
        }
      } catch {}

      let accountName = "Compte Meta Officiel";
      let accountId = "";
      let pageId = "";
      let pageName = "";
      let adAccountId = "";
      let instagramBusinessId = "";

      try {
        const meRes = await fetch(
          `https://graph.facebook.com/v19.0/me?fields=id,name&access_token=${encodeURIComponent(effectiveAccessToken)}`
        );
        const meJson: any = await meRes.json();
        if (meJson?.name) accountName = meJson.name;
        if (meJson?.id) accountId = meJson.id;

        const pagesRes = await fetch(
          `https://graph.facebook.com/v19.0/me/accounts?fields=id,name,instagram_business_account{id,username}&access_token=${encodeURIComponent(effectiveAccessToken)}`
        );
        const pagesJson: any = await pagesRes.json();
        if (Array.isArray(pagesJson?.data) && pagesJson.data[0]) {
          pageId = pagesJson.data[0].id;
          pageName = pagesJson.data[0].name;
          if (pagesJson.data[0].instagram_business_account?.id) {
            instagramBusinessId = pagesJson.data[0].instagram_business_account.id;
          }
        }

        const adsRes = await fetch(
          `https://graph.facebook.com/v19.0/me/adaccounts?fields=id,name&access_token=${encodeURIComponent(effectiveAccessToken)}`
        );
        const adsJson: any = await adsRes.json();
        if (Array.isArray(adsJson?.data) && adsJson.data[0]) {
          adAccountId = adsJson.data[0].id;
        }
      } catch {}

      await upsertOAuthConnection({
        provider: "meta",
        connected: true,
        source: "oauth",
        accountId,
        accountName: pageName || accountName,
        pageId,
        pageName,
        adAccountId,
        channelId: instagramBusinessId || undefined,
        accessToken: effectiveAccessToken,
        expiresAt: effectiveExpiresIn
          ? new Date(Date.now() + effectiveExpiresIn * 1000).toISOString()
          : undefined,
        connectedAt: new Date().toISOString(),
      });

      await recordAdminAuditLog({
        adminId: "admin_principal_001",
        adminEmail: stateCheck.adminEmail || OFFICIAL_CONTACT_EMAIL,
        action: "oauth_connected_meta",
        target: pageName || accountName,
        details: "Connexion OAuth Meta (Facebook & Instagram) établie avec succès.",
        result: "success",
      });

      return { success: true, provider: "meta", accountName: pageName || accountName };
    }

    if (provider === "tiktok") {
      const tokenRes = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_key: creds.clientId,
          client_secret: creds.clientSecret,
          code: query.code,
          grant_type: "authorization_code",
          redirect_uri: redirectUri,
        }).toString(),
      });
      const tokenJson: any = await tokenRes.json();
      if (!tokenRes.ok || !tokenJson.access_token) {
        throw new Error(tokenJson?.error_description || tokenJson?.message || "Échec d'échange du jeton TikTok.");
      }

      await upsertOAuthConnection({
        provider: "tiktok",
        connected: true,
        source: "oauth",
        accountId: tokenJson.open_id || "",
        accountName: "Compte TikTok BMT26",
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token,
        expiresAt: tokenJson.expires_in
          ? new Date(Date.now() + Number(tokenJson.expires_in) * 1000).toISOString()
          : undefined,
        connectedAt: new Date().toISOString(),
      });

      await recordAdminAuditLog({
        adminId: "admin_principal_001",
        adminEmail: stateCheck.adminEmail || OFFICIAL_CONTACT_EMAIL,
        action: "oauth_connected_tiktok",
        details: "Connexion OAuth TikTok établie avec succès.",
        result: "success",
      });

      return { success: true, provider: "tiktok", accountName: "Compte TikTok BMT26" };
    }

    if (provider === "linkedin") {
      const tokenRes = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: query.code,
          redirect_uri: redirectUri,
          client_id: creds.clientId,
          client_secret: creds.clientSecret,
        }).toString(),
      });
      const tokenJson: any = await tokenRes.json();
      if (!tokenRes.ok || !tokenJson.access_token) {
        throw new Error(tokenJson?.error_description || "Échec d'échange du jeton LinkedIn.");
      }

      let accountName = "Compte LinkedIn BMT26";
      let accountId = "";
      try {
        const meRes = await fetch("https://api.linkedin.com/v2/userinfo", {
          headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        });
        const meJson: any = await meRes.json();
        if (meJson?.name) accountName = meJson.name;
        if (meJson?.sub) accountId = meJson.sub;
      } catch {}

      await upsertOAuthConnection({
        provider: "linkedin",
        connected: true,
        source: "oauth",
        accountId,
        accountName,
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token,
        expiresAt: tokenJson.expires_in
          ? new Date(Date.now() + Number(tokenJson.expires_in) * 1000).toISOString()
          : undefined,
        connectedAt: new Date().toISOString(),
      });

      await recordAdminAuditLog({
        adminId: "admin_principal_001",
        adminEmail: stateCheck.adminEmail || OFFICIAL_CONTACT_EMAIL,
        action: "oauth_connected_linkedin",
        target: accountName,
        details: "Connexion OAuth LinkedIn établie avec succès.",
        result: "success",
      });

      return { success: true, provider: "linkedin", accountName };
    }

    // Google OAuth 2.0 (google_ads | youtube | google_play)
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: query.code,
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }).toString(),
    });
    const tokenJson: any = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(tokenJson?.error_description || "Échec d'échange du jeton Google OAuth.");
    }

    let accountName = "Compte Google Officiel";
    let accountId = "";
    let channelId = "";
    try {
      const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      const userJson: any = await userRes.json();
      if (userJson?.email) accountName = userJson.email;
      if (userJson?.id) accountId = userJson.id;

      if (provider === "youtube") {
        const ytRes = await fetch(
          "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
          { headers: { Authorization: `Bearer ${tokenJson.access_token}` } }
        );
        const ytJson: any = await ytRes.json();
        if (Array.isArray(ytJson?.items) && ytJson.items[0]) {
          channelId = ytJson.items[0].id;
          accountName = ytJson.items[0].snippet?.title || accountName;
        }
      }
    } catch {}

    await upsertOAuthConnection({
      provider,
      connected: true,
      source: "oauth",
      accountId,
      accountName,
      channelId: channelId || undefined,
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token,
      expiresAt: tokenJson.expires_in
        ? new Date(Date.now() + Number(tokenJson.expires_in) * 1000).toISOString()
        : undefined,
      connectedAt: new Date().toISOString(),
    });

    await recordAdminAuditLog({
      adminId: "admin_principal_001",
      adminEmail: stateCheck.adminEmail || OFFICIAL_CONTACT_EMAIL,
      action: `oauth_connected_${provider}`,
      target: accountName,
      details: `Connexion OAuth officielle (${provider}) établie avec succès.`,
      result: "success",
    });

    return { success: true, provider, accountName };
  } catch (err: any) {
    await upsertOAuthConnection({
      provider,
      connected: false,
      source: "unconfigured",
      lastError: err?.message || "Erreur OAuth.",
    });
    return {
      success: false,
      provider,
      error: err?.message || "Erreur lors de l'échange OAuth.",
    };
  }
}

/**
 * Renouvellement sécurisé des jetons OAuth côté serveur lorsque supporté par le fournisseur.
 * Ne simule jamais un renouvellement sans réponse authentique du fournisseur.
 */
export async function refreshOAuthConnectionToken(provider: AutomationOAuthProvider): Promise<{
  success: boolean;
  provider: AutomationOAuthProvider;
  expiresAt?: string;
  error?: string;
}> {
  const state = await getAutomationState();
  const conn = state.oauthConnections?.[provider];
  if (!conn || !conn.connected || !conn.accessToken) {
    return {
      success: false,
      provider,
      error: `Aucune connexion OAuth active pour ${provider}.`,
    };
  }

  const creds = getOAuthAppCredentials(provider);
  if (!creds.configured) {
    return {
      success: false,
      provider,
      error: `Identifiants serveur manquants (${creds.envClientIdName} / ${creds.envClientSecretName}).`,
    };
  }

  try {
    if (provider === "meta") {
      const url = new URL("https://graph.facebook.com/v19.0/oauth/access_token");
      url.searchParams.set("grant_type", "fb_exchange_token");
      url.searchParams.set("client_id", creds.clientId);
      url.searchParams.set("client_secret", creds.clientSecret);
      url.searchParams.set("fb_exchange_token", conn.accessToken);
      const res = await fetch(url.toString(), { signal: AbortSignal.timeout(15000) });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok || !data.access_token) {
        return {
          success: false,
          provider,
          error: data?.error?.message || "Impossible de renouveler le jeton Meta.",
        };
      }
      const expiresAt = data.expires_in
        ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString()
        : conn.expiresAt;
      await upsertOAuthConnection({
        ...conn,
        accessToken: data.access_token,
        expiresAt,
        lastCheckedAt: new Date().toISOString(),
        lastError: undefined,
      });
      return { success: true, provider, expiresAt };
    }

    if (provider === "tiktok") {
      if (!conn.refreshToken) {
        return { success: false, provider, error: "Aucun refresh_token TikTok enregistré." };
      }
      const res = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_key: creds.clientId,
          client_secret: creds.clientSecret,
          grant_type: "refresh_token",
          refresh_token: conn.refreshToken,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok || !data.access_token) {
        return { success: false, provider, error: data?.error_description || "Échec du renouvellement TikTok." };
      }
      const expiresAt = data.expires_in
        ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString()
        : undefined;
      await upsertOAuthConnection({
        ...conn,
        accessToken: data.access_token,
        refreshToken: data.refresh_token || conn.refreshToken,
        expiresAt,
        lastCheckedAt: new Date().toISOString(),
        lastError: undefined,
      });
      return { success: true, provider, expiresAt };
    }

    if (provider === "google_ads" || provider === "youtube" || provider === "google_play") {
      if (!conn.refreshToken) {
        return { success: false, provider, error: `Aucun refresh_token Google enregistré pour ${provider}.` };
      }
      const res = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: creds.clientId,
          client_secret: creds.clientSecret,
          grant_type: "refresh_token",
          refresh_token: conn.refreshToken,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok || !data.access_token) {
        return { success: false, provider, error: data?.error_description || "Échec du renouvellement Google." };
      }
      const expiresAt = data.expires_in
        ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString()
        : undefined;
      await upsertOAuthConnection({
        ...conn,
        accessToken: data.access_token,
        expiresAt,
        lastCheckedAt: new Date().toISOString(),
        lastError: undefined,
      });
      return { success: true, provider, expiresAt };
    }

    return {
      success: false,
      provider,
      error: `Le renouvellement automatique n'est pas supporté pour ${provider}.`,
    };
  } catch (err: any) {
    return { success: false, provider, error: err?.message || "Erreur réseau lors du renouvellement." };
  }
}

export async function resolveEffectiveChannelStatus(provider: AutomationOAuthProvider): Promise<{
  provider: AutomationOAuthProvider;
  connected: boolean;
  source: "oauth" | "env" | "unconfigured";
  accountName?: string;
  oauthAppConfigured: boolean;
  lastCheckedAt?: string;
  lastError?: string;
}> {
  const state = await getAutomationState();
  const stored = state.oauthConnections?.[provider];
  const oauthAppConfigured = getOAuthAppCredentials(provider).configured;

  if (stored?.connected && stored.accessToken) {
    return {
      provider,
      connected: true,
      source: stored.source || "oauth",
      accountName: stored.accountName || stored.pageName || "Compte connecté",
      oauthAppConfigured,
      lastCheckedAt: stored.lastCheckedAt,
    };
  }

  // Automatic detection of pre-configured server env tokens (without requiring manual copy)
  if (provider === "meta") {
    const envMetaToken = (process.env.META_ADS_ACCESS_TOKEN || process.env.FACEBOOK_PAGE_ACCESS_TOKEN || "").trim();
    if (envMetaToken) {
      return {
        provider,
        connected: true,
        source: "env",
        accountName: process.env.META_AD_ACCOUNT_ID ? `Meta Ads (${process.env.META_AD_ACCOUNT_ID})` : "Page Facebook / Meta",
        oauthAppConfigured,
      };
    }
  }
  if (provider === "tiktok" && (process.env.TIKTOK_ADS_ACCESS_TOKEN || "").trim()) {
    return {
      provider,
      connected: true,
      source: "env",
      accountName: process.env.TIKTOK_ADVERTISER_ID || "TikTok Ads",
      oauthAppConfigured,
    };
  }
  if (
    provider === "google_ads" &&
    (process.env.GOOGLE_ADS_DEVELOPER_TOKEN || "").trim() &&
    (process.env.GOOGLE_ADS_CUSTOMER_ID || "").trim()
  ) {
    return {
      provider,
      connected: true,
      source: "env",
      accountName: `Google Ads (${process.env.GOOGLE_ADS_CUSTOMER_ID})`,
      oauthAppConfigured,
    };
  }
  if (provider === "youtube" && (process.env.YOUTUBE_CHANNEL_ID || "").trim() && stored?.accessToken) {
    return {
      provider,
      connected: true,
      source: "oauth",
      accountName: `YouTube (${process.env.YOUTUBE_CHANNEL_ID})`,
      oauthAppConfigured,
    };
  }
  if (provider === "linkedin" && (process.env.LINKEDIN_ADS_ACCESS_TOKEN || "").trim()) {
    return {
      provider,
      connected: true,
      source: "env",
      accountName: process.env.LINKEDIN_AD_ACCOUNT_ID || "LinkedIn Ads",
      oauthAppConfigured,
    };
  }
  if (provider === "google_play" && (process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON || "").trim()) {
    return {
      provider,
      connected: true,
      source: "env",
      accountName: "Google Play Service Account",
      oauthAppConfigured,
    };
  }

  return {
    provider,
    connected: false,
    source: "unconfigured",
    oauthAppConfigured,
    lastCheckedAt: stored?.lastCheckedAt,
    lastError: stored?.lastError,
  };
}

// ==================================================
// REAL GRAPHICS & STORE PACKAGE GENERATOR (SHARP)
// ==================================================

async function loadBrandLogoBuffer(): Promise<Buffer | null> {
  const candidates = [
    path.join(process.cwd(), "public", "icons", "veenem-512.png"),
    path.join(process.cwd(), "public", "logo-bmt26.png"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      try {
        return await sharp(p).png().toBuffer();
      } catch {}
    }
  }
  return null;
}

async function generatePngCard(options: {
  outPath: string;
  width: number;
  height: number;
  title: string;
  subtitle: string;
  badge: string;
  cta?: string;
  footer?: string;
}): Promise<string> {
  const { outPath, width, height, title, subtitle, badge, cta, footer } = options;
  ensureDir(path.dirname(outPath));
  const titleLines = wrapTextLines(title, width >= 1100 ? 34 : 22, 3);
  const subLines = wrapTextLines(subtitle, width >= 1100 ? 52 : 34, 3);
  const scale = width >= 1100 ? 1 : width / 1080;
  const isTall = height > width * 1.3;

  const titleFontSize = Math.round((isTall ? 64 : 56) * scale);
  const subFontSize = Math.round((isTall ? 32 : 28) * scale);
  const titleYStart = isTall ? Math.round(height * 0.42) : Math.round(height * 0.44);

  const svg = `
  <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#09090b" />
        <stop offset="55%" stop-color="#18181b" />
        <stop offset="100%" stop-color="#052e16" />
      </linearGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#bg)" />
    <rect x="0" y="0" width="${Math.round(width / 2)}" height="14" fill="#EF2B2D" />
    <rect x="${Math.round(width / 2)}" y="0" width="${Math.ceil(width / 2)}" height="14" fill="#009E49" />
    <circle cx="${width - 90}" cy="120" r="180" fill="#FCD116" fill-opacity="0.06" />
    <circle cx="90" cy="${height - 80}" r="210" fill="#EF2B2D" fill-opacity="0.08" />

    <rect x="${Math.round(width * 0.08)}" y="${Math.round(height * 0.08)}" rx="18" ry="18" width="${Math.min(width * 0.72, 460)}" height="48" fill="#EF2B2D" fill-opacity="0.2" stroke="#EF2B2D" stroke-width="2"/>
    <text x="${Math.round(width * 0.08) + 22}" y="${Math.round(height * 0.08) + 32}" font-family="DejaVu Sans, Arial, sans-serif" font-size="22" font-weight="bold" fill="#FCD116">${escapeXml(badge)}</text>

    <text x="${Math.round(width * 0.08)}" y="${Math.round(height * 0.25)}" font-family="DejaVu Sans, Arial, sans-serif" font-size="${Math.round(42 * scale)}" font-weight="bold" fill="#FFFFFF">VEENEM <tspan fill="#EF2B2D">— BLOCMONDE TV 26</tspan></text>

    ${titleLines
      .map(
        (line, i) =>
          `<text x="${Math.round(width * 0.08)}" y="${titleYStart + i * Math.round(titleFontSize * 1.22)}" font-family="DejaVu Sans, Arial, sans-serif" font-size="${titleFontSize}" font-weight="bold" fill="#FFFFFF">${escapeXml(line)}</text>`
      )
      .join("\n")}

    ${subLines
      .map(
        (line, i) =>
          `<text x="${Math.round(width * 0.08)}" y="${titleYStart + titleLines.length * Math.round(titleFontSize * 1.22) + 34 + i * Math.round(subFontSize * 1.35)}" font-family="DejaVu Sans, Arial, sans-serif" font-size="${subFontSize}" fill="#D6D3D1">${escapeXml(line)}</text>`
      )
      .join("\n")}

    ${
      cta
        ? `<rect x="${Math.round(width * 0.08)}" y="${height - 170}" rx="20" ry="20" width="${Math.min(width * 0.78, 520)}" height="68" fill="#009E49" />
           <text x="${Math.round(width * 0.08) + 32}" y="${height - 126}" font-family="DejaVu Sans, Arial, sans-serif" font-size="28" font-weight="bold" fill="#FFFFFF">${escapeXml(cta)} →</text>`
        : ""
    }

    <text x="${Math.round(width * 0.08)}" y="${height - 54}" font-family="DejaVu Sans, Arial, sans-serif" font-size="20" fill="#A8A29E">${escapeXml(footer || "Ouagadougou, Burkina Faso • Confédération de l'AES • Patriotisme à vie")}</text>
  </svg>`;

  const base = sharp(Buffer.from(svg));
  const logoBuf = await loadBrandLogoBuffer();
  if (logoBuf) {
    const logoSize = Math.round(Math.min(width, height) * 0.14);
    const resizedLogo = await sharp(logoBuf).resize(logoSize, logoSize).png().toBuffer();
    await base
      .composite([
        {
          input: resizedLogo,
          top: Math.round(height * 0.07),
          left: width - logoSize - Math.round(width * 0.08),
        },
      ])
      .png()
      .toFile(outPath);
  } else {
    await base.png().toFile(outPath);
  }
  return outPath;
}

export async function ensurePwaAndStoreGraphicAssets(): Promise<string[]> {
  ensureDir(DISTRIBUTION_ASSETS_DIR);
  const generated: string[] = [];
  const publicIconsDir = path.join(process.cwd(), "public", "icons");
  ensureDir(publicIconsDir);

  const logoSrc = await loadBrandLogoBuffer();
  if (logoSrc) {
    const p192 = path.join(publicIconsDir, "veenem-192.png");
    const p512 = path.join(publicIconsDir, "veenem-512.png");
    const p512m = path.join(publicIconsDir, "veenem-512-maskable.png");
    const pApple = path.join(process.cwd(), "public", "apple-touch-icon.png");

    if (!fs.existsSync(p192)) {
      await sharp(logoSrc).resize(192, 192).png().toFile(p192);
      generated.push("public/icons/veenem-192.png");
    }
    if (!fs.existsSync(p512)) {
      await sharp(logoSrc).resize(512, 512).png().toFile(p512);
      generated.push("public/icons/veenem-512.png");
    }
    if (!fs.existsSync(p512m)) {
      const inner = await sharp(logoSrc).resize(390, 390).png().toBuffer();
      await sharp({
        create: { width: 512, height: 512, channels: 4, background: { r: 9, g: 9, b: 11, alpha: 1 } },
      })
        .composite([{ input: inner, gravity: "center" }])
        .png()
        .toFile(p512m);
      generated.push("public/icons/veenem-512-maskable.png");
    }
    if (!fs.existsSync(pApple)) {
      await sharp(logoSrc).resize(180, 180).flatten({ background: "#09090b" }).png().toFile(pApple);
      generated.push("public/apple-touch-icon.png");
    }

    const ios1024 = path.join(DISTRIBUTION_ASSETS_DIR, "appicon-ios-1024.png");
    await sharp(logoSrc).resize(1024, 1024).flatten({ background: "#09090b" }).png().toFile(ios1024);
    generated.push("assets/appicon-ios-1024.png");
  }

  const featurePath = path.join(DISTRIBUTION_ASSETS_DIR, "feature-graphic-1024x500.png");
  await generatePngCard({
    outPath: featurePath,
    width: 1024,
    height: 500,
    badge: "ASSISTANT IA SOUVERAIN • BURKINA FASO & AES",
    title: "L'intelligence au service de l'information",
    subtitle: "Actualités vérifiées, Fact-Checking anti-infox, Radio/TV directe & Rédaction professionnelle.",
    cta: "Installer VEENEM BMT26",
  });
  generated.push("assets/feature-graphic-1024x500.png");

  const shot1 = path.join(DISTRIBUTION_ASSETS_DIR, "screenshot-home-1080x1920.png");
  await generatePngCard({
    outPath: shot1,
    width: 1080,
    height: 1920,
    badge: "ÉCRAN 1/3 • ACCUEIL & IA SOUVERAINE",
    title: "Posez vos questions et rédigez vos exposés",
    subtitle: "Assistant intelligent multilingue avec vérification multi-sources et synthèse citoyenne en temps réel.",
    cta: "Découvrir VEENEM IA",
  });
  generated.push("assets/screenshot-home-1080x1920.png");

  const shot2 = path.join(DISTRIBUTION_ASSETS_DIR, "screenshot-live-1080x1920.png");
  await generatePngCard({
    outPath: shot2,
    width: 1080,
    height: 1920,
    badge: "ÉCRAN 2/3 • DIRECT RADIO / TV BMT26",
    title: "Suivez l'actualité internationale & AES en direct",
    subtitle: "Alertes instantanées, couverture Ouagadougou, Mali, Niger et interventions citoyennes en duplex.",
    cta: "Écouter le Direct BMT26",
  });
  generated.push("assets/screenshot-live-1080x1920.png");

  const shot3 = path.join(DISTRIBUTION_ASSETS_DIR, "screenshot-factcheck-1080x1920.png");
  await generatePngCard({
    outPath: shot3,
    width: 1080,
    height: 1920,
    badge: "ÉCRAN 3/3 • TRAQUE DES INFOX",
    title: "Vérifiez chaque rumeur avant de partager",
    subtitle: "Corroboration multi-moteurs sur sources officielles, presse reconnue et signalements citoyens.",
    cta: "Vérifier une information",
  });
  generated.push("assets/screenshot-factcheck-1080x1920.png");

  return generated;
}

export async function generateAllDistributionPackages(): Promise<
  Record<DistributionStoreKey, StoreDistributionPackage>
> {
  const baseUrl = getAutomationAppBaseUrl();
  const hostname = new URL(baseUrl).host;
  const now = new Date().toISOString();

  ensureDir(DISTRIBUTION_PACKAGES_DIR);
  await ensurePwaAndStoreGraphicAssets();

  const googlePlayAuth = await resolveEffectiveChannelStatus("google_play");
  const appleConfigured = Boolean(
    process.env.APPLE_ASC_ISSUER_ID?.trim() &&
      process.env.APPLE_ASC_KEY_ID?.trim() &&
      process.env.APPLE_ASC_PRIVATE_KEY?.trim()
  );
  const huaweiConfigured = Boolean(
    process.env.HUAWEI_APPGALLERY_CLIENT_ID?.trim() &&
      process.env.HUAWEI_APPGALLERY_CLIENT_SECRET?.trim()
  );
  const samsungConfigured = Boolean(
    process.env.SAMSUNG_GALAXY_SERVICE_ACCOUNT_ID?.trim() &&
      process.env.SAMSUNG_GALAXY_PRIVATE_KEY?.trim()
  );

  const existingState = await getAutomationState();
  const prevStores = existingState.distributionPackages?.stores || {};

  // 1. Google Play Store Package
  const gpDir = path.join(DISTRIBUTION_PACKAGES_DIR, "google_play");
  ensureDir(gpDir);
  const gpFiles = ["twa-manifest.json", "AndroidManifest.xml", "assetlinks.json", "listing-fr.json", "data-safety.json"];
  fs.writeFileSync(
    path.join(gpDir, "twa-manifest.json"),
    JSON.stringify(
      {
        packageId: PRIMARY_ANDROID_PACKAGE_ID,
        host: hostname,
        name: "VEENEM — BlocMonde TV 26",
        launcherName: "VEENEM",
        themeColor: "#000000",
        navigationColor: "#000000",
        backgroundColor: "#000000",
        enableNotifications: true,
        startUrl: "/",
        iconUrl: `${baseUrl}/icons/veenem-512.png`,
        maskableIconUrl: `${baseUrl}/icons/veenem-512-maskable.png`,
        webManifestUrl: `${baseUrl}/manifest.json`,
        appVersionName: getOfficialAppVersionInfo().displayVersion,
        appVersionCode: getOfficialAppVersionInfo().versionCode,
      },
      null,
      2
    )
  );
  if (fs.existsSync(path.join(process.cwd(), "android", "AndroidManifest.xml"))) {
    fs.copyFileSync(
      path.join(process.cwd(), "android", "AndroidManifest.xml"),
      path.join(gpDir, "AndroidManifest.xml")
    );
  }
  if (fs.existsSync(path.join(process.cwd(), "public", ".well-known", "assetlinks.json"))) {
    fs.copyFileSync(
      path.join(process.cwd(), "public", ".well-known", "assetlinks.json"),
      path.join(gpDir, "assetlinks.json")
    );
  }
  fs.writeFileSync(
    path.join(gpDir, "listing-fr.json"),
    JSON.stringify(
      {
        locale: "fr-FR",
        title: "VEENEM — BlocMonde TV 26",
        shortDescription: "Assistant IA souverain & actualités vérifiées Burkina Faso, AES et monde.",
        fullDescription:
          "VEENEM est la plateforme officielle d'intelligence artificielle et d'information vérifiée de BlocMonde TV 26 (BMT26). Posez vos questions, vérifiez les rumeurs anti-infox, suivez le direct Radio/TV et accédez aux actualités du Burkina Faso, de l'AES et du monde.",
        privacyPolicyUrl: `${baseUrl}/privacy.html`,
        contactEmail: OFFICIAL_CONTACT_EMAIL,
        packageId: PRIMARY_ANDROID_PACKAGE_ID,
      },
      null,
      2
    )
  );
  fs.writeFileSync(
    path.join(gpDir, "data-safety.json"),
    JSON.stringify(
      {
        collectsData: true,
        encryptedInTransit: true,
        userCanRequestDeletion: true,
        deletionContact: OFFICIAL_CONTACT_EMAIL,
        purposes: ["App functionality", "Account management", "Security"],
      },
      null,
      2
    )
  );

  // 2. Apple App Store Package
  const iosDir = path.join(DISTRIBUTION_PACKAGES_DIR, "apple_app_store");
  ensureDir(iosDir);
  const iosFiles = ["Info.plist", "apple-app-site-association", "appstore-metadata.json"];
  fs.writeFileSync(
    path.join(iosDir, "Info.plist"),
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key>
  <string>${PRIMARY_ANDROID_PACKAGE_ID}</string>
  <key>CFBundleDisplayName</key>
  <string>VEENEM</string>
  <key>CFBundleName</key>
  <string>VEENEM — BlocMonde TV 26</string>
  <key>CFBundleShortVersionString</key>
  <string>${getOfficialAppVersionInfo().displayVersion}</string>
  <key>CFBundleVersion</key>
  <string>${getOfficialAppVersionInfo().versionCode}</string>
  <key>VEENEMProductionURL</key>
  <string>${baseUrl}</string>
  <key>NSMicrophoneUsageDescription</key>
  <string>Utilisé uniquement pour la saisie vocale et les interventions Radio Direct BMT26.</string>
</dict>
</plist>
`
  );
  fs.writeFileSync(
    path.join(iosDir, "apple-app-site-association"),
    JSON.stringify(
      {
        applinks: {
          apps: [],
          details: [
            {
              appIDs: [`TEAM_ID.${PRIMARY_ANDROID_PACKAGE_ID}`],
              components: [{ "/": "/*", comment: "VEENEM Universal Links" }],
            },
          ],
        },
        webcredentials: { apps: [`TEAM_ID.${PRIMARY_ANDROID_PACKAGE_ID}`] },
      },
      null,
      2
    )
  );
  fs.writeFileSync(
    path.join(iosDir, "appstore-metadata.json"),
    JSON.stringify(
      {
        bundleId: PRIMARY_ANDROID_PACKAGE_ID,
        sku: "VEENEM_BMT26_2026",
        primaryLocale: "fr-FR",
        name: "VEENEM — BlocMonde TV 26",
        subtitle: "Assistant IA & Info Vérifiée",
        privacyPolicyUrl: `${baseUrl}/privacy.html`,
        supportUrl: `${baseUrl}/download`,
        copyright: "© 2026 BlocMonde TV 26 — Ouedraogo Alassane",
        iconAsset: "assets/appicon-ios-1024.png",
        screenshots: [
          "assets/screenshot-home-1080x1920.png",
          "assets/screenshot-live-1080x1920.png",
          "assets/screenshot-factcheck-1080x1920.png",
        ],
      },
      null,
      2
    )
  );

  // 3. Huawei AppGallery Package
  const hwDir = path.join(DISTRIBUTION_PACKAGES_DIR, "huawei_appgallery");
  ensureDir(hwDir);
  const hwFiles = ["agconnect-manifest.json", "appgallery-listing.json"];
  fs.writeFileSync(
    path.join(hwDir, "agconnect-manifest.json"),
    JSON.stringify(
      {
        packageName: PRIMARY_ANDROID_PACKAGE_ID,
        appName: "VEENEM — BlocMonde TV 26",
        version: getOfficialAppVersionInfo().displayVersion,
        webUrl: baseUrl,
        privacyPolicyUrl: `${baseUrl}/privacy.html`,
      },
      null,
      2
    )
  );
  fs.writeFileSync(
    path.join(hwDir, "appgallery-listing.json"),
    JSON.stringify(
      {
        defaultLang: "fr-FR",
        appName: "VEENEM — BlocMonde TV 26",
        briefInfo: "Assistant IA souverain, actualités AES/internationales et Radio/TV directe.",
        category: "NEWS_AND_MAGAZINES",
        screenshotsCount: 3,
      },
      null,
      2
    )
  );

  // 4. Samsung Galaxy Store Package
  const smDir = path.join(DISTRIBUTION_PACKAGES_DIR, "samsung_galaxy_store");
  ensureDir(smDir);
  const smFiles = ["galaxy-store-manifest.json"];
  fs.writeFileSync(
    path.join(smDir, "galaxy-store-manifest.json"),
    JSON.stringify(
      {
        packageId: PRIMARY_ANDROID_PACKAGE_ID,
        title: "VEENEM — BlocMonde TV 26",
        version: getOfficialAppVersionInfo().displayVersion,
        launchUrl: baseUrl,
        privacyPolicyUrl: `${baseUrl}/privacy.html`,
        supportEmail: OFFICIAL_CONTACT_EMAIL,
      },
      null,
      2
    )
  );

  // 5. PWA Package
  const pwaDir = path.join(DISTRIBUTION_PACKAGES_DIR, "pwa");
  ensureDir(pwaDir);
  const pwaFiles = ["pwa-audit.json"];
  const manifestExists = fs.existsSync(path.join(process.cwd(), "public", "manifest.json"));
  const swExists = fs.existsSync(path.join(process.cwd(), "public", "sw.js"));
  fs.writeFileSync(
    path.join(pwaDir, "pwa-audit.json"),
    JSON.stringify(
      {
        url: baseUrl,
        manifestExists,
        swExists,
        iconsReady: fs.existsSync(path.join(process.cwd(), "public", "icons", "veenem-512.png")),
        appleTouchIconReady: fs.existsSync(path.join(process.cwd(), "public", "apple-touch-icon.png")),
        status: manifestExists && swExists ? "published" : "preparation",
        auditedAt: now,
      },
      null,
      2
    )
  );

  const packages: Record<DistributionStoreKey, StoreDistributionPackage> = {
    google_play: {
      store: "google_play",
      label: "Google Play Store",
      status: prevStores.google_play?.status === "published" ? "published" : "preparation",
      version: getOfficialAppVersionInfo().displayVersion,
      packageId: PRIMARY_ANDROID_PACKAGE_ID,
      connectionStatus: googlePlayAuth.connected ? "connected" : "authorization_required",
      filesGenerated: gpFiles,
      missingExternalAuth: googlePlayAuth.connected
        ? []
        : ["Autorisation développeur Google Play Console (OAuth AndroidPublisher ou compte de service)"],
      notes: "Dossier TWA complet, icônes 512px, bannière 1024x500 et 3 captures générés. Signature Play Console requise pour publication finale.",
      lastGeneratedAt: now,
      lastSyncedAt: prevStores.google_play?.lastSyncedAt,
      storeUrl: prevStores.google_play?.storeUrl,
    },
    apple_app_store: {
      store: "apple_app_store",
      label: "Apple App Store",
      status: prevStores.apple_app_store?.status === "published" ? "published" : "preparation",
      version: getOfficialAppVersionInfo().displayVersion,
      packageId: PRIMARY_ANDROID_PACKAGE_ID,
      connectionStatus: appleConfigured ? "connected" : "authorization_required",
      filesGenerated: iosFiles,
      missingExternalAuth: appleConfigured
        ? []
        : ["Autorisation développeur Apple App Store Connect (Clé API ASC)"],
      notes: "Info.plist, Universal Links (apple-app-site-association), icône 1024px et métadonnées générés.",
      lastGeneratedAt: now,
      lastSyncedAt: prevStores.apple_app_store?.lastSyncedAt,
      storeUrl: prevStores.apple_app_store?.storeUrl,
    },
    huawei_appgallery: {
      store: "huawei_appgallery",
      label: "Huawei AppGallery",
      status: prevStores.huawei_appgallery?.status === "published" ? "published" : "preparation",
      version: getOfficialAppVersionInfo().displayVersion,
      packageId: PRIMARY_ANDROID_PACKAGE_ID,
      connectionStatus: huaweiConfigured ? "connected" : "authorization_required",
      filesGenerated: hwFiles,
      missingExternalAuth: huaweiConfigured ? [] : ["Autorisation Huawei AppGallery Connect"],
      notes: "Manifeste HMS et fiche AppGallery prêts.",
      lastGeneratedAt: now,
    },
    samsung_galaxy_store: {
      store: "samsung_galaxy_store",
      label: "Samsung Galaxy Store",
      status: prevStores.samsung_galaxy_store?.status === "published" ? "published" : "preparation",
      version: getOfficialAppVersionInfo().displayVersion,
      packageId: PRIMARY_ANDROID_PACKAGE_ID,
      connectionStatus: samsungConfigured ? "connected" : "authorization_required",
      filesGenerated: smFiles,
      missingExternalAuth: samsungConfigured ? [] : ["Autorisation Samsung Seller Portal"],
      notes: "Manifeste Samsung Galaxy Store et captures générés.",
      lastGeneratedAt: now,
    },
    pwa: {
      store: "pwa",
      label: "Site Officiel & PWA",
      status: manifestExists && swExists ? "published" : "preparation",
      version: getOfficialAppVersionInfo().displayVersion,
      packageId: PRIMARY_ANDROID_PACKAGE_ID,
      connectionStatus: "connected",
      filesGenerated: pwaFiles,
      missingExternalAuth: [],
      notes: "PWA installable immédiatement en ligne (Manifest + Service Worker + Icônes).",
      lastGeneratedAt: now,
      lastSyncedAt: now,
      storeUrl: baseUrl,
    },
  };

  await saveDistributionPackagesState({
    generatedAt: now,
    stores: packages,
  });

  // Synchronize summary with public distribution config without falsely declaring unpublished stores as live
  await updateDistributionConfig({
    web: {
      platform: "WEB",
      url: baseUrl,
      status: "available",
      version: getOfficialAppVersionInfo().displayVersion,
      updated_at: now,
      notes: "Plateforme web accessible mondialement.",
    },
    pwa: {
      platform: "PWA",
      url: baseUrl,
      status: manifestExists && swExists ? "available" : "pending",
      version: getOfficialAppVersionInfo().displayVersion,
      updated_at: now,
      notes: "PWA avec installation écran d'accueil et mode hors-ligne.",
    },
    android: {
      platform: "ANDROID",
      url: `${baseUrl}/download`,
      status: "available",
      version: getOfficialAppVersionInfo().displayVersion,
      package_id: PRIMARY_ANDROID_PACKAGE_ID,
      updated_at: now,
      notes: "Dossier Android prêt & PWA Android installable immédiatement.",
    },
    google_play: {
      platform: "GOOGLE_PLAY",
      url: packages.google_play.storeUrl || "",
      status: packages.google_play.status === "published" ? "available" : "unavailable",
      version:
        packages.google_play.status === "published"
          ? getOfficialAppVersionInfo().displayVersion
          : "En préparation",
      updated_at: now,
      notes:
        packages.google_play.status === "published"
          ? "Publié et vérifié sur Google Play."
          : "Google Play : en préparation (attente validation compte développeur).",
    },
  });

  return packages;
}

export function resolveSafePackageFile(store: string, filename: string): string | null {
  const validStores: DistributionStoreKey[] = [
    "google_play",
    "apple_app_store",
    "huawei_appgallery",
    "samsung_galaxy_store",
    "pwa",
  ];
  const cleanStore = store === "assets" ? "assets" : validStores.includes(store as any) ? store : null;
  if (!cleanStore) return null;
  if (!/^[a-zA-Z0-9_.\-]+$/.test(filename)) return null;
  const baseDir = path.resolve(DISTRIBUTION_PACKAGES_DIR, cleanStore);
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  if (!fs.existsSync(resolved)) return null;
  return resolved;
}

export function resolveSafeGeneratedAssetFile(filename: string): string | null {
  if (!/^[a-zA-Z0-9_.\-]+\.(png|svg|json|xml|plist|srt)$/.test(filename)) return null;
  const baseDir = path.resolve(GENERATED_ASSETS_DIR);
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  if (!fs.existsSync(resolved)) return null;
  return resolved;
}

export async function syncExternalStoreStatus(store: DistributionStoreKey): Promise<{
  success: boolean;
  store: DistributionStoreKey;
  status: "preparation" | "ready_for_submission" | "published";
  message: string;
}> {
  const packages = await generateAllDistributionPackages();
  const pkg = packages[store];

  if (store === "pwa") {
    return {
      success: true,
      store,
      status: pkg.status,
      message: "PWA vérifiée en ligne et opérationnelle.",
    };
  }

  if (store === "google_play") {
    const gp = await resolveEffectiveChannelStatus("google_play");
    if (!gp.connected) {
      return {
        success: false,
        store,
        status: "preparation",
        message: "Autorisation Google Play Console requise avant vérification de publication.",
      };
    }
    const state = await getAutomationState();
    const token = state.oauthConnections.google_play?.accessToken;
    if (token) {
      try {
        const res = await fetch(
          `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PRIMARY_ANDROID_PACKAGE_ID}/edits`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({}),
          }
        );
        if (res.ok) {
          const editData: any = await res.json();
          const tracksRes = await fetch(
            `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PRIMARY_ANDROID_PACKAGE_ID}/edits/${editData.id}/tracks/production`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          const tracksJson: any = await tracksRes.json();
          const hasCompletedRelease = Array.isArray(tracksJson?.releases) &&
            tracksJson.releases.some((r: any) => r.status === "completed");
          pkg.status = hasCompletedRelease ? "published" : "ready_for_submission";
          pkg.lastSyncedAt = new Date().toISOString();
          if (hasCompletedRelease) {
            pkg.storeUrl = `https://play.google.com/store/apps/details?id=${PRIMARY_ANDROID_PACKAGE_ID}`;
          }
          await saveDistributionPackagesState({
            generatedAt: new Date().toISOString(),
            stores: { ...packages, google_play: pkg },
          });
          return {
            success: true,
            store,
            status: pkg.status,
            message: hasCompletedRelease
              ? "Publication confirmée en production sur Google Play."
              : "Connexion Google Play validée — application en attente de publication en production.",
          };
        }
      } catch (err: any) {
        return {
          success: false,
          store,
          status: "preparation",
          message: `Réponse Google Play API : ${err?.message || "échec de vérification."}`,
        };
      }
    }
    return {
      success: false,
      store,
      status: "preparation",
      message: "Connexion OAuth Google Play requise pour interroger Google Play Developer API.",
    };
  }

  if (store === "huawei_appgallery") {
    const cid = (process.env.HUAWEI_APPGALLERY_CLIENT_ID || "").trim();
    const csec = (process.env.HUAWEI_APPGALLERY_CLIENT_SECRET || "").trim();
    if (!cid || !csec) {
      return {
        success: false,
        store,
        status: "preparation",
        message: "Autorisation Huawei AppGallery Connect requise.",
      };
    }
    try {
      const tokenRes = await fetch("https://connect-api.cloud.huawei.com/api/oauth2/v1/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grant_type: "client_credentials", client_id: cid, client_secret: csec }),
      });
      if (!tokenRes.ok) {
        return {
          success: false,
          store,
          status: "preparation",
          message: `Huawei AppGallery a refusé l'authentification (HTTP ${tokenRes.status}).`,
        };
      }
      pkg.status = "ready_for_submission";
      pkg.lastSyncedAt = new Date().toISOString();
      await saveDistributionPackagesState({
        generatedAt: new Date().toISOString(),
        stores: { ...packages, huawei_appgallery: pkg },
      });
      return {
        success: true,
        store,
        status: "ready_for_submission",
        message: "Connexion Huawei AppGallery vérifiée — dossier prêt pour soumission.",
      };
    } catch (err: any) {
      return { success: false, store, status: "preparation", message: err?.message || "Erreur Huawei." };
    }
  }

  return {
    success: false,
    store,
    status: "preparation",
    message: `Autorisation développeur ${pkg.label} requise pour vérifier ou soumettre en ligne.`,
  };
}

// ==================================================
// AUTOMATED CAMPAIGN PREPARATION (TEXTS + POSTERS + VIDEO SCRIPT)
// ==================================================

export async function prepareAutomatedCampaign(input: {
  name?: string;
  objective?: "app_installs" | "awareness" | "traffic" | "retention";
  platforms?: Array<"facebook" | "instagram" | "tiktok" | "google_ads" | "youtube" | "linkedin">;
  countries?: string[];
  languages?: string[];
  dailyBudgetXof?: number;
  totalBudgetXof?: number;
  topicFocus?: string;
}): Promise<AutomatedAdCampaign> {
  const id = `camp_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  const utmCampaign = `veenem_${id}`;
  const baseUrl = getAutomationAppBaseUrl();
  const destinationUrl = `${baseUrl}/download?utm_source=ads_auto&utm_campaign=${encodeURIComponent(utmCampaign)}`;
  const objective = input.objective || "app_installs";
  const platforms =
    Array.isArray(input.platforms) && input.platforms.length > 0
      ? input.platforms
      : (["facebook", "instagram", "tiktok", "google_ads", "youtube", "linkedin"] as const);
  const countries =
    Array.isArray(input.countries) && input.countries.length > 0
      ? input.countries
      : ["Burkina Faso", "Mali", "Niger", "Côte d'Ivoire", "Sénégal", "France", "Canada"];
  const languages =
    Array.isArray(input.languages) && input.languages.length > 0
      ? input.languages
      : ["Français", "English"];

  const dailyBudgetXof = Math.max(1000, Number(input.dailyBudgetXof) || 5000);
  const totalBudgetXof = Math.max(dailyBudgetXof, Number(input.totalBudgetXof) || dailyBudgetXof * 7);
  const topicFocus =
    (input.topicFocus || "").trim() ||
    "VEENEM – BlocMonde TV 26 : Assistant IA souverain, actualités vérifiées AES & internationales, Radio/TV en direct.";

  let headline = "VEENEM BMT26 — L'IA au service de l'information vérifiée";
  let primaryText =
    "Découvrez VEENEM par BlocMonde TV 26 : posez vos questions, vérifiez les rumeurs, suivez l'actualité du Burkina Faso, de l'AES et du monde, et écoutez la Radio/TV directe.";
  let cta = "Installer VEENEM";
  let hashtags = ["#VEENEM", "#BlocMondeTV26", "#BurkinaFaso", "#AES", "#IAAfricaine", "#FactCheck"];
  let storyboardScenes = [
    {
      scene: 1,
      durationSec: 5,
      visual: "Logo VEENEM BMT26 sur fond noir souverain avec liseré rouge-vert-or",
      textOverlay: "VEENEM — BlocMonde TV 26",
      voiceover: "Et si votre information était enfin rapide, sourcée et souveraine ?",
    },
    {
      scene: 2,
      durationSec: 10,
      visual: "Capture de l'assistant IA VEENEM répondant instantanément avec vérification multi-sources",
      textOverlay: "Posez une question • Vérifiez les rumeurs",
      voiceover: "Avec VEENEM, posez vos questions, préparez vos exposés et traquez les fausses informations en quelques secondes.",
    },
    {
      scene: 3,
      durationSec: 10,
      visual: "Flux d'actualités AES, Internationales et lecteur Direct Radio/TV BMT26",
      textOverlay: "Direct Radio/TV & Actualités AES / Monde",
      voiceover: "Suivez en continu l'actualité du Burkina Faso, de l'AES et du monde entier, même sur connexion mobile.",
    },
    {
      scene: 4,
      durationSec: 5,
      visual: "QR Code officiel et boutons d'installation Android / iOS / Web",
      textOverlay: "Disponible maintenant — Téléchargez VEENEM",
      voiceover: "Installez VEENEM dès maintenant sur votre téléphone.",
    },
  ];
  let generationSource: "gemini" | "bmt26_template" = "bmt26_template";

  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (geminiKey) {
    try {
      const ai = new GoogleGenAI({
        apiKey: geminiKey,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
      });
      const { result: res } = await runGeminiCascade<any>({
        models: ["gemini-3.1-flash-lite", "gemini-4-hydrogen"],
        maxAttemptsPerModel: 2,
        timeoutMs: 16000,
        logPrefix: "[AutomationService]",
        runModel: async (modelName) => {
          return await ai.models.generateContent({
            model: modelName,
            contents: `Prépare une campagne publicitaire internationale professionnelle et honnête pour l'application VEENEM – BlocMonde TV 26 (BMT26).\nObjectif: ${objective}\nPays cibles: ${countries.join(", ")}\nAxe: ${topicFocus}`,
            config: {
              thinkingConfig: {
                thinkingLevel: modelName === "gemini-3.1-flash-lite" ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
              },
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  headline: { type: Type.STRING },
                  primaryText: { type: Type.STRING },
                  cta: { type: Type.STRING },
                  hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
                  scenes: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        scene: { type: Type.INTEGER },
                        durationSec: { type: Type.INTEGER },
                        visual: { type: Type.STRING },
                        textOverlay: { type: Type.STRING },
                        voiceover: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
            },
          });
        },
      });
      const parsed = JSON.parse((res.text || "{}").trim());
      if (parsed.headline) headline = String(parsed.headline).slice(0, 120);
      if (parsed.primaryText) primaryText = String(parsed.primaryText).slice(0, 500);
      if (parsed.cta) cta = String(parsed.cta).slice(0, 40);
      if (Array.isArray(parsed.hashtags) && parsed.hashtags.length > 0) {
        hashtags = parsed.hashtags.slice(0, 8).map((h: any) => String(h));
      }
      if (Array.isArray(parsed.scenes) && parsed.scenes.length >= 3) {
        storyboardScenes = parsed.scenes.slice(0, 5);
      }
      generationSource = "gemini";
    } catch {
      // Graceful fallback to deterministic BMT26 editorial template
    }
  }

  // Generate 3 real downloadable PNG posters (1:1, 16:9, 9:16) via sharp
  ensureDir(GENERATED_ASSETS_DIR);
  const sqFile = `${id}_1080x1080.png`;
  const lsFile = `${id}_1200x628.png`;
  const stFile = `${id}_1080x1920.png`;

  await Promise.all([
    generatePngCard({
      outPath: path.join(GENERATED_ASSETS_DIR, sqFile),
      width: 1080,
      height: 1080,
      badge: "CAMPAGNE INTERNATIONALE VEENEM",
      title: headline,
      subtitle: primaryText,
      cta,
    }),
    generatePngCard({
      outPath: path.join(GENERATED_ASSETS_DIR, lsFile),
      width: 1200,
      height: 628,
      badge: "VEENEM — BLOCMONDE TV 26",
      title: headline,
      subtitle: primaryText,
      cta,
    }),
    generatePngCard({
      outPath: path.join(GENERATED_ASSETS_DIR, stFile),
      width: 1080,
      height: 1920,
      badge: "STORY / REELS / TIKTOK BMT26",
      title: headline,
      subtitle: primaryText,
      cta,
    }),
  ]);

  let elapsed = 0;
  const srtLines = storyboardScenes.map((s, i) => {
    const startSec = elapsed;
    const endSec = elapsed + (Number(s.durationSec) || 5);
    elapsed = endSec;
    const fmt = (sec: number) => {
      const m = String(Math.floor(sec / 60)).padStart(2, "0");
      const ss = String(sec % 60).padStart(2, "0");
      return `00:${m}:${ss},000`;
    };
    return `${i + 1}\n${fmt(startSec)} --> ${fmt(endSec)}\n${s.voiceover}\n`;
  });

  const campaign: AutomatedAdCampaign = {
    id,
    name: (input.name || "").trim() || `Campagne Internationale VEENEM (${new Date().toLocaleDateString("fr-FR")})`,
    objective,
    status: "prepared_awaiting_approval",
    platforms: [...platforms],
    geoTargeting: {
      countries,
      regions: ["Afrique de l'Ouest (AES / UEMOA)", "Afrique Centrale", "Diaspora Europe & Amérique du Nord"],
      languages,
      audienceSegments: [
        "Lecteurs d'actualités internationales et africaines",
        "Étudiants, journalistes et chercheurs",
        "Auditeurs Radio/TV et diaspora",
      ],
    },
    budget: {
      dailyBudgetXof,
      totalBudgetXof,
      currency: "XOF",
      spendAuthorized: false,
    },
    creatives: {
      headline,
      primaryText,
      cta,
      hashtags,
      scriptVideo30s: storyboardScenes.map((s) => `[Scène ${s.scene} - ${s.durationSec}s] ${s.voiceover}`).join("\n"),
      storyboardScenes,
      srtSubtitles: srtLines.join("\n"),
      posterSquareUrl: `/api/automation/assets/${sqFile}`,
      posterLandscapeUrl: `/api/automation/assets/${lsFile}`,
      posterStoryUrl: `/api/automation/assets/${stFile}`,
      generationSource,
    },
    utmCampaign,
    destinationUrl,
    tracking: {
      visits: 0,
      installs: 0,
      registrations: 0,
      conversions: 0,
      externalImpressions: null,
      externalClicks: null,
      externalSpendXof: null,
      externalMetricsSource: "En attente d'autorisation et de connexion régie",
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  await saveAutomatedCampaign(campaign);
  return campaign;
}

export async function authorizeCampaignSpend(params: {
  campaignId: string;
  adminEmail: string;
  confirmSpendAuthorization: boolean;
  dailyBudgetXof?: number;
  totalBudgetXof?: number;
}): Promise<{ success: boolean; campaign?: AutomatedAdCampaign; error?: string }> {
  if (!params.confirmSpendAuthorization) {
    return {
      success: false,
      error: "Autorisation explicite requise : aucune dépense publicitaire ne peut être engagée automatiquement.",
    };
  }
  const campaigns = await listAutomatedCampaigns();
  const camp = campaigns.find((c) => c.id === params.campaignId);
  if (!camp) {
    return { success: false, error: "Campagne introuvable." };
  }

  // Verify that at least one selected platform has a live connected OAuth/API channel before activating externally
  const channelChecks = await Promise.all([
    resolveEffectiveChannelStatus("meta"),
    resolveEffectiveChannelStatus("tiktok"),
    resolveEffectiveChannelStatus("google_ads"),
    resolveEffectiveChannelStatus("youtube"),
    resolveEffectiveChannelStatus("linkedin"),
  ]);
  const connectedCount = channelChecks.filter((c) => c.connected).length;

  camp.budget.spendAuthorized = true;
  camp.budget.approvedByEmail = params.adminEmail;
  camp.budget.approvedAt = new Date().toISOString();
  if (params.dailyBudgetXof && params.dailyBudgetXof >= 1000) {
    camp.budget.dailyBudgetXof = Number(params.dailyBudgetXof);
  }
  if (params.totalBudgetXof && params.totalBudgetXof >= camp.budget.dailyBudgetXof) {
    camp.budget.totalBudgetXof = Number(params.totalBudgetXof);
  }

  if (connectedCount === 0) {
    // Authorization recorded, but stay paused until at least one ad network is connected!
    camp.status = "paused";
    camp.tracking.externalMetricsSource =
      "Budget autorisé par l'administrateur — en attente d'au moins une régie OAuth connectée";
    await saveAutomatedCampaign(camp);
    return {
      success: true,
      campaign: camp,
    };
  }

  camp.status = "active";
  camp.tracking.externalMetricsSource = `Régies connectées (${connectedCount})`;
  await saveAutomatedCampaign(camp);
  return { success: true, campaign: camp };
}

export async function toggleCampaignActivation(
  campaignId: string,
  desiredAction: "activate" | "pause"
): Promise<{ success: boolean; campaign?: AutomatedAdCampaign; error?: string }> {
  const campaigns = await listAutomatedCampaigns();
  const camp = campaigns.find((c) => c.id === campaignId);
  if (!camp) return { success: false, error: "Campagne introuvable." };

  if (desiredAction === "activate") {
    if (!camp.budget.spendAuthorized) {
      return {
        success: false,
        error: "Dépense non autorisée. Veuillez d'abord valider explicitement le budget de cette campagne.",
      };
    }
    const channelChecks = await Promise.all([
      resolveEffectiveChannelStatus("meta"),
      resolveEffectiveChannelStatus("tiktok"),
      resolveEffectiveChannelStatus("google_ads"),
      resolveEffectiveChannelStatus("youtube"),
      resolveEffectiveChannelStatus("linkedin"),
    ]);
    if (!channelChecks.some((c) => c.connected)) {
      return {
        success: false,
        error: "Aucune régie publicitaire connectée. Connectez au moins Facebook, TikTok, Google Ads ou LinkedIn via OAuth.",
      };
    }
    camp.status = "active";
  } else {
    camp.status = "paused";
  }
  await saveAutomatedCampaign(camp);
  return { success: true, campaign: camp };
}

// ==================================================
// FULL DIAGNOSTIC & AUTO-FIX ENGINE
// ==================================================

export async function runAutomaticDiagnosticsAndFix(adminEmail: string): Promise<{
  report: AutomationDiagnosticReport;
  snapshot: any;
}> {
  const autoFixesApplied: string[] = [];
  const checks: AutomationDiagnosticCheck[] = [];

  // 1. Internal Cryptographic Secrets
  await getInternalSecret("sessionSigningSecret");
  await getInternalSecret("oauthStateSecret");
  await getInternalSecret("webhookHmacSecret");
  autoFixesApplied.push("Vérification et génération automatique des secrets cryptographiques internes (sessions, OAuth state, webhooks)");

  // 2. VAPID Push Keys
  let vapid = await getVapidKeys();
  if (!vapid?.publicKey || !vapid?.privateKey) {
    const generatedVapid = webpush.generateVAPIDKeys();
    await saveVapidKeys(generatedVapid);
    vapid = generatedVapid;
    autoFixesApplied.push("Génération automatique des clés Web Push VAPID");
  }

  // 3. Purge expired sessions & stale lockouts
  const purged = await purgeExpiredSecurityRecords();
  if (purged.expiredSessionsRemoved > 0 || purged.staleLockoutsRemoved > 0) {
    autoFixesApplied.push(
      `Nettoyage sécurité : ${purged.expiredSessionsRemoved} session(s) expirée(s) et ${purged.staleLockoutsRemoved} verrouillage(s) obsolète(s) supprimés`
    );
  }

  // 4. Generate/Verify Distribution Packages & Graphic Assets
  const packages = await generateAllDistributionPackages();
  autoFixesApplied.push("Génération et validation des dossiers techniques & visuels (Android, iOS, Huawei, Samsung, PWA)");

  // 5. Core Environment & AI Check
  const baseUrl = getAutomationAppBaseUrl();
  const hasHttps = baseUrl.startsWith("https://");
  const hasGemini = Boolean((process.env.GEMINI_API_KEY || "").trim());
  const pinStatus = await getAdminAuthStatus();

  checks.push({
    id: "check_url",
    category: "config",
    label: "URL Canonique & HTTPS",
    status: hasHttps ? "ok" : "warning",
    detail: `URL active : ${baseUrl}`,
    autoFixable: false,
  });

  checks.push({
    id: "check_secrets",
    category: "security",
    label: "Secrets cryptographiques internes",
    status: "ok",
    detail: "Clés de signature session, OAuth HMAC et Web Push VAPID générées automatiquement côté serveur.",
    autoFixable: true,
  });

  checks.push({
    id: "check_admin_pin",
    category: "security",
    label: "Code PIN / Authentification Administrateur",
    status: pinStatus.pinConfigured ? "ok" : "warning",
    detail: pinStatus.pinConfigured
      ? `PIN administrateur configuré (${pinStatus.source}) + authentification Google vérifiée active.`
      : "Authentification Google Administrateur active. Vous pouvez aussi définir un code PIN initial depuis l'écran d'accès admin.",
    autoFixable: false,
    solution: pinStatus.pinConfigured ? undefined : "Définir un code PIN initial dans la console ou via ADMIN_PIN.",
  });

  checks.push({
    id: "check_gemini",
    category: "ai",
    label: "Moteur IA Serveur (Gemini)",
    status: hasGemini ? "ok" : "warning",
    detail: hasGemini
      ? "Clé GEMINI_API_KEY détectée côté serveur."
      : "Clé GEMINI_API_KEY absente de l'environnement serveur — modèles éditoriaux de secours actifs sans blocage.",
    autoFixable: false,
    solution: hasGemini ? undefined : "Configurer GEMINI_API_KEY dans Settings > Secrets.",
  });

  // 6. Payment Gateways
  const payConfig = await getPaymentGatewayConfig();
  checks.push({
    id: "check_payments",
    category: "payments",
    label: "Passerelles de Paiement (LigdiCash / CinetPay)",
    status: payConfig.isConfigured ? "ok" : "warning",
    detail: payConfig.isConfigured
      ? `Passerelle active : ${payConfig.provider.toUpperCase()} (${payConfig.environment}).`
      : "Aucune passerelle marchande connectée côté serveur.",
    autoFixable: false,
    solution: payConfig.isConfigured
      ? undefined
      : "Autoriser les identifiants marchands LigdiCash ou CinetPay côté serveur pour encaisser en direct.",
  });

  // 7. OAuth & Ad Networks
  const [meta, tiktok, googleAds, youtube, linkedin, googlePlay] = await Promise.all([
    resolveEffectiveChannelStatus("meta"),
    resolveEffectiveChannelStatus("tiktok"),
    resolveEffectiveChannelStatus("google_ads"),
    resolveEffectiveChannelStatus("youtube"),
    resolveEffectiveChannelStatus("linkedin"),
    resolveEffectiveChannelStatus("google_play"),
  ]);

  const callbacks = getOAuthCallbackUrls(baseUrl);

  const requiredExternalAuthorizations: AutomationDiagnosticReport["requiredExternalAuthorizations"] = [
    {
      id: "meta",
      name: "Facebook & Instagram (Meta)",
      type: "oauth",
      status: meta.connected ? "connected" : "authorization_required",
      reason: meta.connected ? `Connecté (${meta.accountName})` : "Autorisation OAuth Meta requise pour publier et lancer des campagnes.",
      actionHint: meta.oauthAppConfigured
        ? "Cliquer sur « Autoriser via OAuth officiel » dans le panneau ci-dessous."
        : "Configurer l'application Meta OAuth côté serveur puis cliquer sur « Autoriser via OAuth officiel ».",
      callbackUrl: callbacks.meta,
    },
    {
      id: "tiktok",
      name: "TikTok Ads",
      type: "oauth",
      status: tiktok.connected ? "connected" : "authorization_required",
      reason: tiktok.connected ? `Connecté (${tiktok.accountName})` : "Autorisation OAuth TikTok requise.",
      actionHint: "Connexion officielle OAuth TikTok.",
      callbackUrl: callbacks.tiktok,
    },
    {
      id: "google_ads",
      name: "Google Ads",
      type: "oauth",
      status: googleAds.connected ? "connected" : "authorization_required",
      reason: googleAds.connected ? `Connecté (${googleAds.accountName})` : "Autorisation Google Ads requise.",
      actionHint: "Connexion officielle Google OAuth.",
      callbackUrl: callbacks.google,
    },
    {
      id: "youtube",
      name: "YouTube",
      type: "oauth",
      status: youtube.connected ? "connected" : "authorization_required",
      reason: youtube.connected ? `Connecté (${youtube.accountName})` : "Autorisation chaîne YouTube requise.",
      actionHint: "Connexion officielle Google / YouTube OAuth.",
      callbackUrl: callbacks.google,
    },
    {
      id: "linkedin",
      name: "LinkedIn Ads",
      type: "oauth",
      status: linkedin.connected ? "connected" : "authorization_required",
      reason: linkedin.connected ? `Connecté (${linkedin.accountName})` : "Autorisation OAuth LinkedIn requise.",
      actionHint: "Connexion officielle LinkedIn OAuth.",
      callbackUrl: callbacks.linkedin,
    },
    {
      id: "google_play",
      name: "Google Play Console",
      type: "store",
      status: packages.google_play.connectionStatus,
      reason:
        packages.google_play.status === "published"
          ? "Publié sur Google Play"
          : "Dossier Android prêt — connexion développeur Google Play requise pour publier.",
      actionHint: "Autorisation Google Play Console (OAuth AndroidPublisher ou compte de service).",
      callbackUrl: callbacks.google,
    },
    {
      id: "apple_app_store",
      name: "Apple App Store Connect",
      type: "store",
      status: packages.apple_app_store.connectionStatus,
      reason: "Dossier iOS prêt — autorisation compte développeur Apple requise pour soumettre.",
      actionHint: "Autorisation API App Store Connect.",
    },
    {
      id: "huawei_appgallery",
      name: "Huawei AppGallery",
      type: "store",
      status: packages.huawei_appgallery.connectionStatus,
      reason: "Dossier Huawei prêt — autorisation Huawei Developer requise.",
      actionHint: "Autorisation AppGallery Connect.",
    },
    {
      id: "samsung_galaxy_store",
      name: "Samsung Galaxy Store",
      type: "store",
      status: packages.samsung_galaxy_store.connectionStatus,
      reason: "Dossier Samsung prêt — autorisation Samsung Seller Portal requise.",
      actionHint: "Autorisation Samsung Galaxy Store.",
    },
    {
      id: "payments",
      name: "Passerelle de Paiement (LigdiCash / CinetPay)",
      type: "payment",
      status: payConfig.isConfigured ? "connected" : "authorization_required",
      reason: payConfig.isConfigured
        ? `Opérationnelle (${payConfig.provider})`
        : "Identifiants marchands non configurés côté serveur.",
      actionHint: "Activation des identifiants marchands sécurisés côté serveur.",
    },
  ];

  const generalConfigStatus: "Opérationnelle" | "Incomplète" =
    hasHttps && packages.pwa.status === "published" ? "Opérationnelle" : "Incomplète";
  const securityStatus: "Validée" | "À corriger" = "Validée";

  const report: AutomationDiagnosticReport = {
    runAt: new Date().toISOString(),
    generalConfigStatus,
    securityStatus,
    autoFixesApplied,
    checks,
    requiredExternalAuthorizations,
  };

  await saveDistributionPackagesState(
    { generatedAt: report.runAt, stores: packages },
    report
  );

  await recordAdminAuditLog({
    adminId: "admin_principal_001",
    adminEmail,
    action: "automation_diagnostic_autofix",
    details: `Diagnostic et correction automatique exécutés (${autoFixesApplied.length} opérations internes appliquées).`,
    result: "success",
  });

  const snapshot = await getAutomationDashboardSnapshot();
  return { report, snapshot };
}

export async function getAutomationDashboardSnapshot() {
  const state = await getAutomationState();
  const baseUrl = getAutomationAppBaseUrl();
  const callbacks = getOAuthCallbackUrls(baseUrl);
  const payConfig = await getPaymentGatewayConfig();
  const pinStatus = await getAdminAuthStatus();
  const distConfig = await getDistributionConfig();

  const [meta, tiktok, googleAds, youtube, linkedin, googlePlay] = await Promise.all([
    resolveEffectiveChannelStatus("meta"),
    resolveEffectiveChannelStatus("tiktok"),
    resolveEffectiveChannelStatus("google_ads"),
    resolveEffectiveChannelStatus("youtube"),
    resolveEffectiveChannelStatus("linkedin"),
    resolveEffectiveChannelStatus("google_play"),
  ]);

  // Ensure packages exist on first load without failing
  let stores = state.distributionPackages?.stores;
  if (!stores || !stores.google_play || !stores.apple_app_store || !stores.pwa) {
    stores = await generateAllDistributionPackages();
  }

  const campaigns = await listAutomatedCampaigns();
  const activeCampaignsCount = campaigns.filter((c) => c.status === "active").length;
  const recentLogs = (await getAdminAuditLogs()).slice(0, 20);

  const hasHttps = baseUrl.startsWith("https://");
  const hasInternalSecrets = Boolean(
    state.internalSecrets?.sessionSigningSecret &&
      state.internalSecrets?.oauthStateSecret &&
      state.internalSecrets?.webhookHmacSecret
  );

  const generalConfigStatus: "Opérationnelle" | "Incomplète" =
    hasHttps && hasInternalSecrets && stores?.pwa?.status === "published"
      ? "Opérationnelle"
      : "Incomplète";

  const securityStatus: "Validée" | "À corriger" = hasInternalSecrets ? "Validée" : "À corriger";

  const errorsAndSolutions: Array<{
    id: string;
    severity: "info" | "warning" | "error";
    title: string;
    detail: string;
    solution: string;
  }> = [];

  if (!pinStatus.pinConfigured) {
    errorsAndSolutions.push({
      id: "pin_unconfigured",
      severity: "warning",
      title: "Code PIN secondaire non encore défini",
      detail: "La console est actuellement protégée par votre authentification Google vérifiée.",
      solution: "Définissez un code PIN personnel dans l'onglet Sécurité ou lors de la prochaine connexion.",
    });
  }
  if (!process.env.GEMINI_API_KEY?.trim()) {
    errorsAndSolutions.push({
      id: "gemini_missing",
      severity: "warning",
      title: "Clé GEMINI_API_KEY non détectée côté serveur",
      detail: "Les créations publicitaires utilisent le modèle éditorial local BMT26.",
      solution: "Vérifiez la variable GEMINI_API_KEY dans les paramètres Secrets du serveur.",
    });
  }
  if (!payConfig.isConfigured) {
    errorsAndSolutions.push({
      id: "payments_unconfigured",
      severity: "info",
      title: "Passerelle de paiement marchande non connectée",
      detail: "LigdiCash et CinetPay ne sont pas encore activés sur ce serveur.",
      solution: "Renseignez les identifiants marchands LigdiCash ou CinetPay dans Settings > Secrets.",
    });
  }
  for (const ch of [meta, tiktok, googleAds, youtube, linkedin]) {
    if (!ch.connected) {
      errorsAndSolutions.push({
        id: `oauth_${ch.provider}`,
        severity: "info",
        title: `${ch.provider.toUpperCase()} non connecté`,
        detail: ch.oauthAppConfigured
          ? "Prêt pour l'autorisation officielle en un clic."
          : "En attente de validation de l'application OAuth officielle côté serveur.",
        solution: ch.oauthAppConfigured
          ? "Cliquez sur « Autoriser via OAuth officiel » ci-dessous."
          : "Connectez l'application OAuth officielle du réseau concerné sur le serveur.",
      });
    }
  }

  return {
    baseUrl,
    callbacks,
    statuses: {
      generalConfig: generalConfigStatus,
      security: securityStatus,
      googlePlay: stores?.google_play?.status === "published" ? "Publié" : "En préparation",
      appleStore: stores?.apple_app_store?.status === "published" ? "Publié" : "En préparation",
      huaweiAppGallery: stores?.huawei_appgallery?.status === "published" ? "Publié" : "En préparation",
      samsungGalaxyStore: stores?.samsung_galaxy_store?.status === "published" ? "Publié" : "En préparation",
      pwa: stores?.pwa?.status === "published" ? "Publié" : "En préparation",
      facebook: meta.connected ? "Connecté" : "Non connecté",
      tiktok: tiktok.connected ? "Connecté" : "Non connecté",
      googleAds: googleAds.connected ? "Connecté" : "Non connecté",
      youtube: youtube.connected ? "Connecté" : "Non connecté",
      linkedin: linkedin.connected ? "Connecté" : "Non connecté",
      payments: payConfig.isConfigured ? "Connectés" : "Non connectés",
      campaigns: activeCampaignsCount > 0 ? "Actives" : "Suspendues",
    },
    channels: {
      meta,
      tiktok,
      google_ads: googleAds,
      youtube,
      linkedin,
      google_play: googlePlay,
    },
    paymentsDetail: {
      configured: payConfig.isConfigured,
      provider: payConfig.provider,
      environment: payConfig.environment,
    },
    stores,
    distributionConfig: distConfig,
    campaigns,
    recentOperations: recentLogs,
    errorsAndSolutions,
    lastDiagnosticReport: state.lastDiagnosticReport || null,
    internalSecuritySummary: {
      secretsGenerated: hasInternalSecrets,
      secretsGeneratedAt: state.internalSecrets?.generatedAt || null,
      vapidConfigured: Boolean((await getVapidKeys())?.publicKey),
      adminPinConfigured: pinStatus.pinConfigured,
    },
  };
}
