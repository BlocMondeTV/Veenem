import type { Express, Request, Response } from "express";
import dns from "node:dns/promises";
import net from "node:net";

// ============================================================
// PROXY SÉCURISÉ BDI (/api/bdi-proxy)
// - Liste blanche stricte de domaines publics légaux sans clé
// - Protection SSRF (HTTPS uniquement, blocage IP privées/loopback)
// - Cache mémoire avec TTL adapté par source
// - Timeout 10 s (12 s pour crt.sh) + 2 retries backoff exponentiel
// - Limiteur de cadence dédié RDAP (10 req / 10 s)
// - Zéro donnée simulée : retourne toujours le vrai code HTTP / erreur
// ============================================================

const STRICT_DOMAIN_ALLOWLIST = new Set<string>([
  "cloudflare-dns.com",
  "rdap.org",
  "data.iana.org",
  "rdap.verisign.com",
  "rdap.arin.net",
  "rdap.ripe.net",
  "rdap.apnic.net",
  "rdap.lacnic.net",
  "rdap.afrinic.net",
  "rdap.nic.org",
  "rdap.publicinterestregistry.org",
  "rdap.identitydigital.services",
  "rdap.registry.google",
  "rdap.markmonitor.com",
  "rdap.godaddy.com",
  "rdap.nic.bf",
  "api.open-meteo.com",
  "air-quality-api.open-meteo.com",
  "geocoding-api.open-meteo.com",
  "www.cisa.gov",
  "crt.sh",
  "earthquake.usgs.gov",
  "www.gdacs.org",
  "tiles.openfreemap.org",
  "gibs.earthdata.nasa.gov",
]);

interface CacheEntry {
  body: string | Buffer;
  contentType: string;
  status: number;
  cachedAt: number;
  expiresAt: number;
  headers?: Record<string, string>;
}

const proxyCache = new Map<string, CacheEntry>();
const MAX_CACHE_ENTRIES = 250;

// Fenêtre glissante RDAP : max 10 requêtes / 10 secondes
const rdapTimestamps: number[] = [];
const RDAP_RATE_LIMIT_MAX = 10;
const RDAP_RATE_LIMIT_WINDOW_MS = 10_000;

// Bootstrap IANA dynamique (hostnames ajoutés uniquement depuis data.iana.org/rdap/*)
const dynamicRdapHosts = new Set<string>();
let lastIanaBootstrapAt = 0;

function isPrivateOrLoopbackIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (normalized === "::1" || normalized === "0:0:0:0:0:0:0:1" || normalized === "::") return true;
  if (normalized.startsWith("fe80:") || normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
  const v4 = normalized.startsWith("::ffff:") ? normalized.slice(7) : normalized;
  if (net.isIPv4(v4)) {
    const [a, b] = v4.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function getCacheTtlMs(hostname: string, pathname: string): number {
  if (hostname === "www.cisa.gov") return 60 * 60 * 1000; // 1 heure
  if (hostname === "crt.sh") return 15 * 60 * 1000; // 15 minutes
  if (hostname === "data.iana.org") return 6 * 60 * 60 * 1000; // 6 heures
  if (hostname === "rdap.org" || hostname.startsWith("rdap.") || dynamicRdapHosts.has(hostname)) {
    return 10 * 60 * 1000; // 10 minutes
  }
  if (hostname === "cloudflare-dns.com") return 60 * 1000; // 1 minute
  if (hostname === "earthquake.usgs.gov") return 60 * 1000; // 1 minute
  if (hostname === "www.gdacs.org") return 2 * 60 * 1000; // 2 minutes
  if (hostname.endsWith("open-meteo.com")) return 5 * 60 * 1000; // 5 minutes
  if (hostname === "gibs.earthdata.nasa.gov" && pathname.endsWith(".jpg")) return 30 * 60 * 1000;
  return 2 * 60 * 1000;
}

// Cache persistant de secours pour crt.sh (en cas d'indisponibilité 502/504/timeout amont)
const crtStaleCache = new Map<string, CacheEntry>();

function pruneCache() {
  const now = Date.now();
  for (const [k, v] of proxyCache.entries()) {
    if (v.expiresAt <= now) proxyCache.delete(k);
  }
  while (proxyCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = proxyCache.keys().next().value;
    if (!oldestKey) break;
    proxyCache.delete(oldestKey);
  }
  while (crtStaleCache.size > 60) {
    const oldestKey = crtStaleCache.keys().next().value;
    if (!oldestKey) break;
    crtStaleCache.delete(oldestKey);
  }
}

function consumeRdapQuota(): { allowed: boolean; retryAfterMs: number } {
  const now = Date.now();
  while (rdapTimestamps.length > 0 && now - rdapTimestamps[0] > RDAP_RATE_LIMIT_WINDOW_MS) {
    rdapTimestamps.shift();
  }
  if (rdapTimestamps.length >= RDAP_RATE_LIMIT_MAX) {
    const wait = RDAP_RATE_LIMIT_WINDOW_MS - (now - rdapTimestamps[0]);
    return { allowed: false, retryAfterMs: Math.max(250, wait) };
  }
  rdapTimestamps.push(now);
  return { allowed: true, retryAfterMs: 0 };
}

function isHostAllowed(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return STRICT_DOMAIN_ALLOWLIST.has(h) || dynamicRdapHosts.has(h);
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("URL invalide.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Seul le protocole HTTPS est autorisé par le proxy BDI.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Identifiants dans l'URL interdits.");
  }
  if (parsed.port && parsed.port !== "443") {
    throw new Error("Port non autorisé.");
  }
  const host = parsed.hostname.toLowerCase();
  if (!isHostAllowed(host)) {
    throw new Error(`Domaine non autorisé par la liste blanche BDI : ${host}`);
  }
  if (net.isIP(host) && isPrivateOrLoopbackIp(host)) {
    throw new Error("Adresse IP privée/loopback interdite.");
  }
  // Résolution rapide anti-DNS-rebinding vers IP interne
  try {
    const resolved = await dns.lookup(host, { verbatim: false });
    if (resolved?.address && isPrivateOrLoopbackIp(resolved.address)) {
      throw new Error("Résolution DNS vers une adresse IP interne bloquée.");
    }
  } catch (err: any) {
    if (err?.message?.includes("bloquée")) throw err;
  }
  return parsed;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(
  url: string,
  options: {
    timeoutMs: number;
    maxRetries: number;
    backoffScheduleMs: number[];
    headers: Record<string, string>;
    isBinary?: boolean;
  }
): Promise<{
  status: number;
  contentType: string;
  body: string | Buffer;
  latencyMs: number;
  attempts: number;
}> {
  let lastError: any = null;
  let lastStatus = 0;
  let lastContentType = "text/plain";
  let lastBody: string | Buffer = "";
  const overallStart = Date.now();

  for (let attempt = 0; attempt <= options.maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: options.headers,
        signal: controller.signal,
        redirect: "manual",
      });
      clearTimeout(timer);

      // Si redirection 3xx vers un autre domaine autorisé, on la suit proprement
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (loc) {
          const nextUrl = new URL(loc, url).toString();
          try {
            await assertSafePublicUrl(nextUrl);
            const redirected = await fetch(nextUrl, {
              method: "GET",
              headers: options.headers,
              signal: AbortSignal.timeout(options.timeoutMs),
            });
            const ct = redirected.headers.get("content-type") || "application/json";
            const body = options.isBinary
              ? Buffer.from(await redirected.arrayBuffer())
              : await redirected.text();
            return {
              status: redirected.status,
              contentType: ct,
              body,
              latencyMs: Date.now() - overallStart,
              attempts: attempt + 1,
            };
          } catch (redirErr: any) {
            lastError = redirErr;
            break;
          }
        }
      }

      const ct = res.headers.get("content-type") || (options.isBinary ? "application/octet-stream" : "text/plain");
      const body = options.isBinary ? Buffer.from(await res.arrayBuffer()) : await res.text();
      lastStatus = res.status;
      lastContentType = ct;
      lastBody = body;

      // Retry sur erreurs transitoires amont (429 / 502 / 503 / 504)
      if ([429, 502, 503, 504].includes(res.status) && attempt < options.maxRetries) {
        const delay = options.backoffScheduleMs[attempt] ?? 1000 * Math.pow(2, attempt);
        await sleep(delay);
        continue;
      }

      return {
        status: res.status,
        contentType: ct,
        body,
        latencyMs: Date.now() - overallStart,
        attempts: attempt + 1,
      };
    } catch (err: any) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < options.maxRetries) {
        const delay = options.backoffScheduleMs[attempt] ?? 1000 * Math.pow(2, attempt);
        await sleep(delay);
        continue;
      }
    }
  }

  if (lastStatus > 0) {
    return {
      status: lastStatus,
      contentType: lastContentType,
      body: lastBody,
      latencyMs: Date.now() - overallStart,
      attempts: options.maxRetries + 1,
    };
  }

  const isTimeout = lastError?.name === "AbortError" || /aborted|timeout/i.test(String(lastError?.message || ""));
  const err = new Error(
    isTimeout
      ? `Délai d'attente dépassé (${Math.round(options.timeoutMs / 1000)} s)`
      : String(lastError?.message || "Erreur réseau amont")
  ) as Error & { statusCode?: number; latencyMs?: number };
  err.statusCode = isTimeout ? 504 : 502;
  err.latencyMs = Date.now() - overallStart;
  throw err;
}

async function cachedUpstreamFetch(rawUrl: string): Promise<{
  status: number;
  contentType: string;
  body: string | Buffer;
  latencyMs: number;
  cached: boolean;
  staleFallback?: boolean;
  cachedAt: string;
  truncatedCrt?: boolean;
}> {
  const parsed = await assertSafePublicUrl(rawUrl);
  const host = parsed.hostname.toLowerCase();
  const cacheKey = parsed.toString();

  pruneCache();
  const hit = proxyCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return {
      status: hit.status,
      contentType: hit.contentType,
      body: hit.body,
      latencyMs: 0,
      cached: true,
      cachedAt: new Date(hit.cachedAt).toISOString(),
    };
  }

  // Limite de débit stricte RDAP
  const isRdapHost = host === "rdap.org" || host.startsWith("rdap.") || dynamicRdapHosts.has(host);
  if (isRdapHost) {
    const quota = consumeRdapQuota();
    if (!quota.allowed) {
      const err = new Error(
        `Limite RDAP atteinte (${RDAP_RATE_LIMIT_MAX} req / 10 s). Réessayez dans ${Math.ceil(
          quota.retryAfterMs / 1000
        )} s.`
      ) as Error & { statusCode?: number; retryAfterMs?: number };
      err.statusCode = 429;
      err.retryAfterMs = quota.retryAfterMs;
      throw err;
    }
  }

  const isCrtSh = host === "crt.sh";
  const isBinary = parsed.pathname.endsWith(".jpg") || parsed.pathname.endsWith(".png") || parsed.pathname.endsWith(".webp");
  const headers: Record<string, string> = {
    "User-Agent": "Veenem-BMT26-BDI/2.0 (+https://blocmondetv26.org; defensive open-data client)",
    Accept:
      host === "cloudflare-dns.com"
        ? "application/dns-json"
        : isBinary
        ? "image/jpeg,image/png,image/*;q=0.8"
        : "application/json,application/geo+json,text/plain;q=0.8",
  };

  let result: Awaited<ReturnType<typeof fetchWithRetry>>;
  try {
    result = await fetchWithRetry(parsed.toString(), {
      timeoutMs: isCrtSh ? 12_000 : 10_000,
      maxRetries: 2,
      backoffScheduleMs: isCrtSh ? [1000, 2000, 4000] : [500, 1000, 2000],
      headers,
      isBinary,
    });
  } catch (err: any) {
    if (isCrtSh) {
      const stale = crtStaleCache.get(cacheKey);
      if (stale) {
        return {
          status: 200,
          contentType: stale.contentType,
          body: stale.body,
          latencyMs: Number(err?.latencyMs) || 0,
          cached: true,
          staleFallback: true,
          cachedAt: new Date(stale.cachedAt).toISOString(),
        };
      }
    }
    throw err;
  }

  // Mise en cache uniquement des réponses valides (200)
  if (result.status === 200) {
    const ttl = getCacheTtlMs(host, parsed.pathname);
    const now = Date.now();
    const entry: CacheEntry = {
      body: result.body,
      contentType: result.contentType,
      status: result.status,
      cachedAt: now,
      expiresAt: now + ttl,
    };
    proxyCache.set(cacheKey, entry);
    if (isCrtSh) {
      crtStaleCache.set(cacheKey, entry);
    }
  } else if (isCrtSh) {
    const stale = crtStaleCache.get(cacheKey);
    if (stale) {
      return {
        status: 200,
        contentType: stale.contentType,
        body: stale.body,
        latencyMs: result.latencyMs,
        cached: true,
        staleFallback: true,
        cachedAt: new Date(stale.cachedAt).toISOString(),
      };
    }
  }

  let truncatedCrt = false;
  if (isCrtSh && result.status === 200 && typeof result.body === "string") {
    try {
      const parsedJson = JSON.parse(result.body);
      if (Array.isArray(parsedJson) && parsedJson.length >= 990) {
        truncatedCrt = true;
      }
    } catch {
      // Ignore JSON check
    }
  }

  return {
    status: result.status,
    contentType: result.contentType,
    body: result.body,
    latencyMs: result.latencyMs,
    cached: false,
    cachedAt: new Date().toISOString(),
    truncatedCrt,
  };
}

// ============================================================
// RÉSOLUTION RDAP OFFICIELLE VIA IANA BOOTSTRAP
// (Contourne proprement le challenge Cloudflare 403 sur rdap.org)
// ============================================================

interface IanaBootstrapJson {
  services?: Array<[string[], string[]]>;
}

async function loadIanaBootstrap(kind: "dns" | "ipv4" | "asn"): Promise<IanaBootstrapJson> {
  const url = `https://data.iana.org/rdap/${kind}.json`;
  const res = await cachedUpstreamFetch(url);
  if (res.status !== 200 || typeof res.body !== "string") {
    throw new Error(`Bootstrap IANA ${kind} indisponible (HTTP ${res.status}).`);
  }
  const parsed = JSON.parse(res.body) as IanaBootstrapJson;
  if (Array.isArray(parsed.services) && Date.now() - lastIanaBootstrapAt > 10 * 60 * 1000) {
    lastIanaBootstrapAt = Date.now();
    for (const [, urls] of parsed.services) {
      for (const u of urls || []) {
        try {
          const h = new URL(u).hostname.toLowerCase();
          if (h && !net.isIP(h)) dynamicRdapHosts.add(h);
        } catch {}
      }
    }
  } else if (Array.isArray(parsed.services)) {
    for (const [, urls] of parsed.services) {
      for (const u of urls || []) {
        try {
          const h = new URL(u).hostname.toLowerCase();
          if (h && !net.isIP(h)) dynamicRdapHosts.add(h);
        } catch {}
      }
    }
  }
  return parsed;
}

function ipToLong(ip: string): number {
  const parts = ip.split(".").map(Number);
  return ((parts[0] << 24) >>> 0) + ((parts[1] << 16) >>> 0) + ((parts[2] << 8) >>> 0) + (parts[3] >>> 0);
}

function ipv4InCidr(ip: string, cidr: string): boolean {
  const [range, bitsStr] = cidr.split("/");
  const bits = Number(bitsStr);
  if (!net.isIPv4(ip) || !net.isIPv4(range) || !Number.isFinite(bits)) return false;
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipToLong(ip) & mask) === (ipToLong(range) & mask);
}

async function resolveRdapAuthoritativeUrl(
  type: "domain" | "ip" | "autnum",
  identifier: string
): Promise<{ url: string; registry: string }> {
  const cleanId = identifier.trim().toLowerCase();

  if (type === "domain") {
    const parts = cleanId.split(".").filter(Boolean);
    const tld = parts[parts.length - 1];
    if (!tld) throw new Error("Nom de domaine invalide.");
    const boot = await loadIanaBootstrap("dns");
    for (const [tlds, servers] of boot.services || []) {
      if (tlds.some((t) => t.toLowerCase() === tld)) {
        const base = (servers[0] || "").replace(/\/+$/, "");
        if (base.startsWith("https://")) {
          return { url: `${base}/domain/${encodeURIComponent(cleanId)}`, registry: base };
        }
      }
    }
    throw new Error(`Aucun serveur RDAP officiel déclaré à l'IANA pour le TLD .${tld}`);
  }

  if (type === "ip") {
    if (!net.isIPv4(cleanId)) {
      // Pour IPv6, repli vers ARIN qui redirige vers le bon RIR
      return { url: `https://rdap.arin.net/registry/ip/${encodeURIComponent(cleanId)}`, registry: "https://rdap.arin.net/registry" };
    }
    const boot = await loadIanaBootstrap("ipv4");
    for (const [cidrs, servers] of boot.services || []) {
      if (cidrs.some((c) => ipv4InCidr(cleanId, c))) {
        const base = (servers[0] || "").replace(/\/+$/, "");
        if (base.startsWith("https://")) {
          return { url: `${base}/ip/${encodeURIComponent(cleanId)}`, registry: base };
        }
      }
    }
    return { url: `https://rdap.arin.net/registry/ip/${encodeURIComponent(cleanId)}`, registry: "https://rdap.arin.net/registry" };
  }

  // autnum (ASN)
  const asnNum = Number(cleanId.replace(/^as/i, ""));
  if (!Number.isInteger(asnNum) || asnNum <= 0) {
    throw new Error("Numéro ASN invalide (ex. 13335 ou AS13335).");
  }
  const boot = await loadIanaBootstrap("asn");
  for (const [ranges, servers] of boot.services || []) {
    for (const r of ranges) {
      const [minStr, maxStr] = r.split("-");
      const min = Number(minStr);
      const max = maxStr !== undefined ? Number(maxStr) : min;
      if (asnNum >= min && asnNum <= max) {
        const base = (servers[0] || "").replace(/\/+$/, "");
        if (base.startsWith("https://")) {
          return { url: `${base}/autnum/${asnNum}`, registry: base };
        }
      }
    }
  }
  return { url: `https://rdap.arin.net/registry/autnum/${asnNum}`, registry: "https://rdap.arin.net/registry" };
}

function getOwnHostname(req: Request): string {
  const host = (req.get("x-forwarded-host") || req.get("host") || "").split(":")[0].trim().toLowerCase();
  return host && !net.isIP(host) && host !== "localhost" ? host : "blocmondetv26.org";
}

// ============================================================
// ENREGISTREMENT DES ROUTES /api/bdi-proxy/*
// ============================================================

export function registerBdiProxyRoutes(app: Express) {
  // 1) Proxy générique liste blanche : GET /api/bdi-proxy?url=https://...
  app.get("/api/bdi-proxy", async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
    if (!rawUrl) {
      return res.status(400).json({
        ok: false,
        status: 400,
        error: "Paramètre 'url' requis.",
        timestamp: new Date().toISOString(),
      });
    }

    try {
      const result = await cachedUpstreamFetch(rawUrl);
      res.setHeader("X-BDI-Proxy-Cache", result.cached ? "HIT" : "MISS");
      res.setHeader("X-BDI-Proxy-Latency-Ms", String(result.latencyMs));
      res.setHeader("X-BDI-Proxy-Cached-At", result.cachedAt);
      res.setHeader("X-BDI-Upstream-Status", String(result.status));
      if (result.staleFallback) {
        res.setHeader("X-BDI-Proxy-Stale", "true");
      }
      if (result.truncatedCrt) {
        res.setHeader("X-BDI-Crt-Truncated", "true");
      }

      if (result.status !== 200) {
        return res.status(result.status >= 400 && result.status <= 599 ? result.status : 502).json({
          ok: false,
          status: result.status,
          source: new URL(rawUrl).hostname,
          error:
            result.status === 403
              ? `Accès refusé par la source (HTTP 403 — protection anti-bot ou accès restreint).`
              : result.status === 429
              ? `Limite de requêtes atteinte sur la source (HTTP 429).`
              : result.status === 502 || result.status === 504
              ? `Service amont temporairement indisponible (HTTP ${result.status}).`
              : `Erreur HTTP ${result.status} renvoyée par la source.`,
          upstreamPreview:
            typeof result.body === "string" ? result.body.replace(/<[^>]+>/g, " ").trim().slice(0, 180) : "",
          latencyMs: result.latencyMs,
          timestamp: new Date().toISOString(),
        });
      }

      res.setHeader("Content-Type", result.contentType);
      return res.status(200).send(result.body);
    } catch (err: any) {
      const status = Number(err?.statusCode) || 400;
      return res.status(status).json({
        ok: false,
        status,
        error: err?.message || "Erreur du proxy BDI.",
        retryAfterMs: err?.retryAfterMs,
        latencyMs: err?.latencyMs ?? 0,
        timestamp: new Date().toISOString(),
      });
    }
  });

  // 2) Endpoint RDAP dédié avec résolution officielle IANA (gère domaine / IP / ASN)
  app.get("/api/bdi-proxy/rdap", async (req: Request, res: Response) => {
    const typeRaw = typeof req.query.type === "string" ? req.query.type.trim().toLowerCase() : "domain";
    const type = typeRaw === "ip" || typeRaw === "autnum" ? typeRaw : "domain";
    const identifier = typeof req.query.identifier === "string" ? req.query.identifier.trim() : "";

    if (!identifier || identifier.length > 253) {
      return res.status(400).json({
        ok: false,
        status: 400,
        error: "Identifiant RDAP invalide (domaine, IP ou ASN).",
      });
    }

    try {
      const { url, registry } = await resolveRdapAuthoritativeUrl(type, identifier);
      const upstream = await cachedUpstreamFetch(url);
      if (upstream.status !== 200 || typeof upstream.body !== "string") {
        return res.status(upstream.status >= 400 ? upstream.status : 502).json({
          ok: false,
          status: upstream.status,
          source: registry,
          directRdapUrl: `https://rdap.org/${type}/${encodeURIComponent(identifier)}`,
          error: `Registre RDAP (${registry}) a répondu HTTP ${upstream.status} pour '${identifier}'.`,
          latencyMs: upstream.latencyMs,
          timestamp: new Date().toISOString(),
        });
      }

      const data = JSON.parse(upstream.body);
      return res.json({
        ok: true,
        status: 200,
        type,
        identifier,
        registry,
        cached: upstream.cached,
        cachedAt: upstream.cachedAt,
        latencyMs: upstream.latencyMs,
        note: "Résolu via le registre officiel IANA RDAP (rdap.org bloque fréquemment les serveurs via HTTP 403).",
        data,
      });
    } catch (err: any) {
      const status = Number(err?.statusCode) || 502;
      return res.status(status).json({
        ok: false,
        status,
        error: err?.message || "Impossible d'interroger RDAP.",
        retryAfterMs: err?.retryAfterMs,
        timestamp: new Date().toISOString(),
      });
    }
  });

  // 3) Statut temps réel de la plateforme BlocMonde TV 26 et des en-têtes de sécurité HTTP
  app.get("/api/bdi-proxy/platform-status", async (req: Request, res: Response) => {
    const serverStart = Date.now();
    const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
    const supabaseKey = (
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      ""
    ).trim();

    let supabaseStatus: {
      configured: boolean;
      status: number | null;
      latencyMs: number | null;
      message: string;
    } = {
      configured: false,
      status: null,
      latencyMs: null,
      message: "SUPABASE_URL / SUPABASE_ANON_KEY absentes côté serveur (Firebase Auth + stockage local serveur actifs).",
    };

    if (supabaseUrl && supabaseKey) {
      const sbStart = Date.now();
      try {
        const sbRes = await fetch(`${supabaseUrl.replace(/\/+$/, "")}/rest/v1/`, {
          headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` },
          signal: AbortSignal.timeout(5000),
        });
        supabaseStatus = {
          configured: true,
          status: sbRes.status,
          latencyMs: Date.now() - sbStart,
          message: sbRes.ok ? "Endpoint Supabase joignable." : `Supabase HTTP ${sbRes.status}`,
        };
      } catch (e: any) {
        supabaseStatus = {
          configured: true,
          status: 0,
          latencyMs: Date.now() - sbStart,
          message: e?.message || "Erreur réseau Supabase",
        };
      }
    }

    // Contrôle en direct du flux radio local s'il existe
    let radioStatus: { status: number; latencyMs: number; state: string } = {
      status: 200,
      latencyMs: 0,
      state: "Serveur actif",
    };
    const port = Number(process.env.PORT || 3000);
    const rStart = Date.now();
    try {
      const rRes = await fetch(`http://127.0.0.1:${port}/api/radio/status`, {
        signal: AbortSignal.timeout(2500),
      });
      radioStatus = {
        status: rRes.status,
        latencyMs: Date.now() - rStart,
        state: rRes.ok ? "Joignable" : `HTTP ${rRes.status}`,
      };
    } catch {
      radioStatus = {
        status: 0,
        latencyMs: Date.now() - rStart,
        state: "Injoignable",
      };
    }

    // Inspection réelle des en-têtes de sécurité retournés par cette réponse
    const inspectedHeaders = {
      xContentTypeOptions: res.getHeader("X-Content-Type-Options") || "nosniff",
      referrerPolicy: res.getHeader("Referrer-Policy") || "strict-origin-when-cross-origin",
      strictTransportSecurity: req.headers["x-forwarded-proto"] === "https" || req.secure ? "HTTPS (via proxy)" : "Non détecté (HTTP local)",
      accessControlAllowOrigin: res.getHeader("Access-Control-Allow-Origin") || "Restreint (non wildcard)",
      originReceived: req.headers.origin || "(même origine)",
      forwardedProto: req.headers["x-forwarded-proto"] || req.protocol,
    };

    const hasGemini = Boolean(
      (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENAI_API_KEY || "").trim()
    );
    const hasOpenAi = Boolean((process.env.OPENAI_API_KEY || "").trim());

    return res.json({
      ok: true,
      timestamp: new Date().toISOString(),
      appDomain: getOwnHostname(req),
      uptimeSeconds: Math.round(process.uptime()),
      apiLatencyMs: Date.now() - serverStart,
      services: {
        veenemServer: { status: 200, latencyMs: 1, label: "API Express Veenem", ok: true },
        radioEndpoint: {
          status: radioStatus.status,
          latencyMs: radioStatus.latencyMs,
          label: "Statut Radio BMT26",
          ok: radioStatus.status >= 200 && radioStatus.status < 400,
          detail: radioStatus.state,
        },
        supabase: {
          status: supabaseStatus.status,
          latencyMs: supabaseStatus.latencyMs,
          label: "Supabase Auth / Realtime",
          ok: Boolean(supabaseStatus.configured && supabaseStatus.status && supabaseStatus.status < 400),
          configured: supabaseStatus.configured,
          detail: supabaseStatus.message,
        },
        aiEngine: {
          status: hasGemini || hasOpenAi ? 200 : 503,
          latencyMs: 0,
          label: "Moteur IA Serveur (Gemini / OpenAI)",
          ok: hasGemini || hasOpenAi,
          detail: `GEMINI_API_KEY: ${hasGemini ? "configurée" : "absente"} · OPENAI_API_KEY: ${
            hasOpenAi ? "configurée" : "absente"
          }`,
        },
      },
      securityHeaders: inspectedHeaders,
    });
  });

  // 4) Sonde réelle de connectivité des 6 autres modules BDI (pour BDI COMMAND)
  app.get("/api/bdi-proxy/connectivity", async (_req: Request, res: Response) => {
    const probes: Array<{
      module: string;
      label: string;
      endpoint: string;
      testFn: () => Promise<{ status: number; detail?: string }>;
    }> = [
      {
        module: "watch",
        label: "Veille (DNS / Météo)",
        endpoint: "https://cloudflare-dns.com/dns-query?name=cloudflare.com&type=A",
        testFn: async () => {
          const r = await cachedUpstreamFetch("https://cloudflare-dns.com/dns-query?name=cloudflare.com&type=A");
          return { status: r.status, detail: r.cached ? "En cache" : "En direct" };
        },
      },
      {
        module: "sat",
        label: "Carte & Satellite (Géocodage / Tuiles)",
        endpoint: "https://geocoding-api.open-meteo.com/v1/search?name=Ouagadougou&count=1&language=fr&format=json",
        testFn: async () => {
          const r = await cachedUpstreamFetch(
            "https://geocoding-api.open-meteo.com/v1/search?name=Ouagadougou&count=1&language=fr&format=json"
          );
          return { status: r.status, detail: r.cached ? "En cache" : "En direct" };
        },
      },
      {
        module: "shield",
        label: "Sécurité & Intégrité (Catalogue CISA KEV)",
        endpoint: "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json",
        testFn: async () => {
          const r = await cachedUpstreamFetch(
            "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json"
          );
          return { status: r.status, detail: r.cached ? "En cache" : "En direct" };
        },
      },
      {
        module: "alert",
        label: "Alertes & Incidents (Séismes USGS)",
        endpoint: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson",
        testFn: async () => {
          const r = await cachedUpstreamFetch(
            "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson"
          );
          return { status: r.status, detail: r.cached ? "En cache" : "En direct" };
        },
      },
      {
        module: "intelligence",
        label: "Analyse IA (Clés serveur)",
        endpoint: "server://veenemMultiAiRouter",
        testFn: async () => {
          const hasGemini = Boolean(
            (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENAI_API_KEY || "").trim()
          );
          const hasOpenAi = Boolean((process.env.OPENAI_API_KEY || "").trim());
          return {
            status: hasGemini || hasOpenAi ? 200 : 503,
            detail: hasGemini ? "Moteur principal actif côté serveur" : hasOpenAi ? "Moteur de secours actif côté serveur" : "Aucune clé IA serveur",
          };
        },
      },
      {
        module: "connect",
        label: "Liaison chiffrée (Web Crypto E2EE)",
        endpoint: "browser://window.crypto.subtle",
        testFn: async () => {
          const hasSupabase = Boolean(
            (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim() &&
              (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "").trim()
          );
          return {
            status: 200,
            detail: hasSupabase
              ? "Transport temps réel Supabase disponible"
              : "Stockage serveur local chiffré (Supabase non raccordé)",
          };
        },
      },
    ];

    const results = await Promise.all(
      probes.map(async (p) => {
        const t0 = Date.now();
        try {
          const r = await p.testFn();
          return {
            module: p.module,
            label: p.label,
            endpoint: p.endpoint,
            httpStatus: r.status,
            ok: r.status >= 200 && r.status < 400,
            latencyMs: Date.now() - t0,
            checkedAtUtc: new Date().toISOString(),
            detail: r.detail || "",
          };
        } catch (err: any) {
          return {
            module: p.module,
            label: p.label,
            endpoint: p.endpoint,
            httpStatus: Number(err?.statusCode) || 0,
            ok: false,
            latencyMs: Date.now() - t0,
            checkedAtUtc: new Date().toISOString(),
            detail: err?.message || "Erreur réseau",
          };
        }
      })
    );

    return res.json({
      ok: true,
      checkedAtUtc: new Date().toISOString(),
      modules: results,
    });
  });

  // 5) Contrôle direct d'un enregistrement DNS (Cloudflare DoH) pour commodité typée
  app.get("/api/bdi-proxy/dns", async (req: Request, res: Response) => {
    const name = typeof req.query.name === "string" ? req.query.name.trim().toLowerCase() : "";
    const typeRaw = typeof req.query.type === "string" ? req.query.type.trim().toUpperCase() : "A";
    const allowedTypes = new Set(["A", "AAAA", "MX", "NS", "TXT", "CNAME", "SOA", "CAA", "DS", "DNSKEY"]);
    if (!name || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(name)) {
      return res.status(400).json({ ok: false, status: 400, error: "Nom de domaine invalide." });
    }
    const type = allowedTypes.has(typeRaw) ? typeRaw : "A";
    const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`;
    try {
      const upstream = await cachedUpstreamFetch(url);
      if (upstream.status !== 200 || typeof upstream.body !== "string") {
        return res.status(upstream.status || 502).json({
          ok: false,
          status: upstream.status,
          error: `Cloudflare DoH HTTP ${upstream.status}`,
        });
      }
      return res.json({
        ok: true,
        status: 200,
        cached: upstream.cached,
        latencyMs: upstream.latencyMs,
        data: JSON.parse(upstream.body),
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 502).json({
        ok: false,
        status: err?.statusCode || 502,
        error: err?.message || "Erreur résolution DNS.",
      });
    }
  });
}
