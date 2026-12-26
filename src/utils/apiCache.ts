/**
 * Gestionnaire de requêtes réseau avec déduplication et cache en mémoire à courte durée
 * Optimisé pour connexions mobiles (3G/4G/Edge) :
 * - Évite les requêtes HTTP redondantes simultanées (in-flight coalescing)
 * - Réutilise les données récentes pendant une fenêtre courte (15s à 60s) sans risque d'obsolescence
 * - Supporte le rafraîchissement forcé (forceRefresh)
 */

interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttlMs: number;
}

const MAX_API_CACHE_ENTRIES = 100;
const memoryCache = new Map<string, CacheEntry<any>>();
const inFlightRequests = new Map<string, Promise<any>>();

export function isLowBandwidthConnection(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
  if (!conn) return false;
  if (conn.saveData) return true;
  const eff = String(conn.effectiveType || "").toLowerCase();
  return eff === "slow-2g" || eff === "2g" || eff === "3g";
}

export function withCompactQueryParam(url: string): string {
  if (!isLowBandwidthConnection()) return url;
  if (url.includes("compact=")) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}compact=1`;
}

function setMemoryCacheBounded(key: string, entry: CacheEntry<any>) {
  if (memoryCache.has(key)) memoryCache.delete(key);
  memoryCache.set(key, entry);
  while (memoryCache.size > MAX_API_CACHE_ENTRIES) {
    const oldest = memoryCache.keys().next().value;
    if (oldest === undefined) break;
    memoryCache.delete(oldest);
  }
}

export interface CachedFetchOptions {
  ttlMs?: number;
  forceRefresh?: boolean;
  timeoutMs?: number;
}

/**
 * Exécute une requête GET JSON avec déduplication, cache intelligent et repli hors-ligne / réseau faible
 */
export async function cachedFetchJson<T = any>(
  url: string,
  options: CachedFetchOptions = {}
): Promise<T> {
  const lowBandwidth = isLowBandwidthConnection();
  const baseTtl = options.ttlMs ?? 20000;
  const ttlMs = lowBandwidth ? Math.max(baseTtl, 45000) : baseTtl;
  const timeoutMs = options.timeoutMs ?? (lowBandwidth ? 18000 : 12000);
  const forceRefresh = options.forceRefresh ?? false;
  const now = Date.now();

  // 1. Vérifier si une entrée valide existe déjà en mémoire et n'est pas expirée
  if (!forceRefresh) {
    const cached = memoryCache.get(url);
    if (cached && now - cached.timestamp < cached.ttlMs) {
      return cached.data as T;
    }
  }

  // 2. Si une requête pour la même URL est déjà en cours, partager la promesse (in-flight deduplication)
  if (!forceRefresh && inFlightRequests.has(url)) {
    return inFlightRequests.get(url) as Promise<T>;
  }

  // 3. Récupérer un snapshot localStorage si disponible (pour démarrage à froid immédiat)
  const isBootstrapUrl = url.includes("/api/config") || url.includes("/api/broadcast/alerts") || url.includes("/api/knowledge");
  const localKey = `bmt26_apicache_${url}`;

  const fetchPromise = (async (): Promise<T> => {
    // Fonction interne pour tenter le fetch avec timeout
    const attemptFetch = async (isRetry = false): Promise<T> => {
      const controller = new AbortController();
      const effectiveTimeout = isRetry ? Math.min(timeoutMs, 8000) : timeoutMs;
      const timer = setTimeout(() => controller.abort(), effectiveTimeout);

      try {
        const response = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        clearTimeout(timer);

        if (!response.ok) {
          throw new Error(`HTTP_${response.status}`);
        }

        const data = await response.json();

        // Enregistrer dans le cache mémoire borné
        setMemoryCacheBounded(url, {
          data,
          timestamp: Date.now(),
          ttlMs,
        });

        // Miroir persistant localStorage pour endpoints clés
        if (isBootstrapUrl && typeof window !== "undefined" && window.localStorage) {
          try {
            localStorage.setItem(localKey, JSON.stringify({ data, timestamp: Date.now() }));
          } catch {}
        }

        return data as T;
      } catch (err: any) {
        clearTimeout(timer);

        // Tentative unique de réessai (500ms) en cas de timeout ou perte transitoire
        if (!isRetry && (err.name === "AbortError" || err.message?.includes("network") || err.message?.includes("Failed to fetch"))) {
          await new Promise((r) => setTimeout(r, 500));
          return attemptFetch(true);
        }

        // Repli gracieux : si la requête échoue sur réseau instable, vérifier si on a une version périmée (stale)
        const staleMemory = memoryCache.get(url);
        if (staleMemory && staleMemory.data) {
          return staleMemory.data as T;
        }

        // Repli localStorage si démarrage hors ligne (ignorer les captures trop anciennes quand en ligne)
        if (isBootstrapUrl && typeof window !== "undefined" && window.localStorage) {
          try {
            const raw = localStorage.getItem(localKey);
            if (raw) {
              const parsed = JSON.parse(raw);
              const isOnline = typeof navigator !== "undefined" ? navigator.onLine !== false : true;
              const ageMs = parsed?.timestamp ? Date.now() - Number(parsed.timestamp) : Infinity;
              if (parsed?.data && (!isOnline || ageMs < 30 * 60 * 1000)) {
                return parsed.data as T;
              }
            }
          } catch {}
        }

        throw err;
      }
    };

    try {
      return await attemptFetch(false);
    } finally {
      inFlightRequests.delete(url);
    }
  })();

  inFlightRequests.set(url, fetchPromise);
  return fetchPromise;
}

/**
 * Invalide une URL ou un motif d'URLs dans le cache mémoire et localStorage
 */
export function invalidateApiCache(urlPattern?: string | RegExp) {
  if (!urlPattern) {
    memoryCache.clear();
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && k.startsWith("bmt26_apicache_")) {
            localStorage.removeItem(k);
          }
        }
      } catch {}
    }
    return;
  }

  for (const key of memoryCache.keys()) {
    if (typeof urlPattern === "string" && key.includes(urlPattern)) {
      memoryCache.delete(key);
    } else if (urlPattern instanceof RegExp && urlPattern.test(key)) {
      memoryCache.delete(key);
    }
  }

  if (typeof window !== "undefined" && window.localStorage) {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const lsKey = localStorage.key(i);
        if (!lsKey || !lsKey.startsWith("bmt26_apicache_")) continue;
        const urlPart = lsKey.replace("bmt26_apicache_", "");
        if (
          (typeof urlPattern === "string" && urlPart.includes(urlPattern)) ||
          (urlPattern instanceof RegExp && urlPattern.test(urlPart))
        ) {
          localStorage.removeItem(lsKey);
        }
      }
    } catch {}
  }
}
