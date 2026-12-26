import fs from "fs";
import path from "path";

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
}

let cachedWebApiKey: string | null = null;

function getFirebaseWebApiKey(): string | null {
  if (cachedWebApiKey) return cachedWebApiKey;
  const envKey = (process.env.FIREBASE_WEB_API_KEY || "").trim();
  if (envKey) {
    cachedWebApiKey = envKey;
    return cachedWebApiKey;
  }
  try {
    const cfgPath = path.join(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf-8"));
      if (parsed?.apiKey && typeof parsed.apiKey === "string") {
        cachedWebApiKey = parsed.apiKey.trim();
        return cachedWebApiKey;
      }
    }
  } catch {
    // Ignore config read failures
  }
  return null;
}

/**
 * Verifies a Firebase Authentication ID Token server-side using Google Identity Toolkit's accounts:lookup API.
 * Requires no IAM / service-account credentials and cannot be forged by client headers.
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser | null> {
  const cleanToken = (idToken || "").replace(/^Bearer\s+/i, "").trim();
  // Firebase ID tokens are compact JWTs with 3 dot-separated segments
  if (!cleanToken || cleanToken.split(".").length !== 3 || cleanToken.length < 40) {
    return null;
  }

  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) {
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: cleanToken }),
        signal: controller.signal,
      }
    );

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
        disabled?: boolean;
      }>;
    };

    const fbUser = data?.users?.[0];
    if (!fbUser || fbUser.disabled || !fbUser.localId) {
      return null;
    }

    return {
      uid: fbUser.localId,
      email: (fbUser.email || "").trim().toLowerCase(),
      emailVerified: Boolean(fbUser.emailVerified),
      displayName: fbUser.displayName,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
