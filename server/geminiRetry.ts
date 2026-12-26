/**
 * Utilitaires partagés de résilience, backoff exponentiel et journalisation propre
 * pour les appels Google GenAI (@google/genai).
 * Évite les cascades d'erreurs bruyantes lors des pics de demande temporaires (HTTP 503 UNAVAILABLE).
 */

export function isTransientGeminiError(err: any): boolean {
  if (!err) return false;
  const status = err?.status ?? err?.code ?? err?.error?.code;
  if (status === 503 || status === 502 || status === 504 || status === 500) {
    return true;
  }
  const msg = String(err?.message || err?.error?.message || err || "");
  const lower = msg.toLowerCase();
  return (
    msg.includes("503") ||
    msg.includes("502") ||
    msg.includes("504") ||
    lower.includes("unavailable") ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("temporarily") ||
    lower.includes("spikes in demand") ||
    lower.includes("timeout") ||
    lower.includes("délai de réponse dépassé") ||
    lower.includes("chunk stall") ||
    lower.includes("econnreset") ||
    lower.includes("etimedout") ||
    lower.includes("eai_again") ||
    lower.includes("socket hang up") ||
    lower.includes("fetch failed")
  );
}

export function isQuotaOrRateLimitError(err: any): boolean {
  if (!err) return false;
  const status = err?.status ?? err?.code ?? err?.error?.code;
  if (status === 429) return true;
  const msg = String(err?.message || err?.error?.message || err || "");
  const lower = msg.toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  );
}

export function isDailyQuotaExhaustedError(err: any): boolean {
  if (!isQuotaOrRateLimitError(err)) return false;
  const msg = String(err?.message || err?.error?.message || err || "").toLowerCase();
  return (
    msg.includes("perday") ||
    msg.includes("requests per day") ||
    msg.includes("freetier") ||
    msg.includes("free_tier_requests")
  );
}

export function isModelNotFoundError(err: any): boolean {
  if (!err) return false;
  const status = err?.status ?? err?.code ?? err?.error?.code;
  if (status === 404) return true;
  const msg = String(err?.message || err?.error?.message || err || "");
  return msg.includes("404") || msg.includes("NOT_FOUND");
}

export function formatShortGeminiReason(err: any): string {
  if (!err) return "indisponibilité temporaire";
  if (isQuotaOrRateLimitError(err)) return "quota temporairement atteint (429)";
  if (isModelNotFoundError(err)) return "modèle non disponible (404)";
  const msg = String(err?.message || err || "");
  const lower = msg.toLowerCase();
  if (
    msg.includes("503") ||
    lower.includes("unavailable") ||
    lower.includes("high demand") ||
    lower.includes("overloaded")
  ) {
    return "pic de demande temporaire (503)";
  }
  if (lower.includes("timeout") || lower.includes("délai") || lower.includes("chunk stall")) {
    return "délai de réponse dépassé";
  }
  // Nettoyage : jamais de JSON brut dans les journaux
  const sanitized = msg.replace(/[\r\n]+/g, " ").replace(/\{.*\}/g, "").trim();
  return (sanitized || "indisponible").slice(0, 90);
}

export function computeBackoffDelayMs(retryIndex: number, baseMs = 550): number {
  const exp = baseMs * Math.pow(2, Math.max(0, retryIndex));
  const jitter = Math.floor(Math.random() * 250);
  return Math.min(exp + jitter, 3800);
}

export function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      if (signal) {
        signal.removeEventListener("abort", onAbort);
      }
      resolve();
    }, ms);
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

export function isTimeoutError(err: any): boolean {
  if (!err) return false;
  const msg = String(err?.message || err?.error?.message || err || "").toLowerCase();
  return (
    msg.includes("timeout") ||
    msg.includes("délai de réponse dépassé") ||
    msg.includes("chunk stall") ||
    msg.includes("etimedout") ||
    err?.name === "AbortError"
  );
}

export interface GeminiCascadeOptions<T> {
  models: string[];
  maxAttemptsPerModel?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  abortSignal?: AbortSignal;
  cooldownMap?: Map<string, number>;
  fastFailoverOnTransient?: boolean;
  transientCooldownMs?: number;
  logPrefix?: string;
  runModel: (model: string, attempt: number) => Promise<T | null | undefined>;
}

export async function runGeminiCascade<T>(options: GeminiCascadeOptions<T>): Promise<{
  result: T;
  model: string;
}> {
  const {
    models,
    maxAttemptsPerModel = 2,
    baseDelayMs = 450,
    timeoutMs = 14000,
    abortSignal,
    cooldownMap,
    fastFailoverOnTransient = false,
    transientCooldownMs = 45000,
    logPrefix = "[Veenem Gemini]",
    runModel,
  } = options;

  const uniqueModels = Array.from(new Set(models.filter(Boolean)));
  const nowTs = Date.now();
  const readyModels = cooldownMap
    ? uniqueModels.filter((m) => (cooldownMap.get(m) || 0) <= nowTs)
    : uniqueModels;
  const cooledModels = cooldownMap
    ? uniqueModels.filter((m) => (cooldownMap.get(m) || 0) > nowTs)
    : [];
  const candidateModels = [...readyModels, ...cooledModels];

  let lastErr: any = null;

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
    const model = candidateModels[mIdx];
    const hasNextModel = mIdx + 1 < candidateModels.length;
    // Le modèle principal a droit au maximum à 1 nouvelle tentative courte en cas de 503 (soit 2 essais max),
    // les modèles de repli basculent immédiatement au suivant s'ils échouent aussi.
    const modelAttempts =
      mIdx === 0
        ? Math.min(2, Math.max(1, maxAttemptsPerModel))
        : 1;

    for (let attempt = 0; attempt < modelAttempts; attempt++) {
      if (abortSignal?.aborted) {
        throw new Error("Requête annulée");
      }

      if (attempt > 0) {
        await sleepWithAbort(computeBackoffDelayMs(attempt - 1, baseDelayMs), abortSignal);
        if (abortSignal?.aborted) {
          throw new Error("Requête annulée");
        }
      }

      let timeoutTimer: NodeJS.Timeout | null = null;
      try {
        const execPromise = runModel(model, attempt);
        const result = timeoutMs > 0
          ? await Promise.race([
              execPromise,
              new Promise<never>((_, reject) => {
                timeoutTimer = setTimeout(
                  () => reject(new Error(`Timeout Gemini (${timeoutMs}ms) sur ${model}`)),
                  timeoutMs
                );
              }),
            ])
          : await execPromise;

        if (timeoutTimer) clearTimeout(timeoutTimer);

        if (result !== null && result !== undefined) {
          return { result, model };
        }
      } catch (err: any) {
        if (timeoutTimer) clearTimeout(timeoutTimer);
        lastErr = err;
        const isQuota = isQuotaOrRateLimitError(err);
        const isDailyQuota = isDailyQuotaExhaustedError(err);
        const isNotFound = isModelNotFoundError(err);
        const isTimeout = isTimeoutError(err);
        const isTransient = isTransientGeminiError(err);

        if (isQuota) {
          if (cooldownMap) cooldownMap.set(model, Date.now() + (isDailyQuota ? 900000 : 120000));
          if (hasNextModel) {
            console.info(`${logPrefix} ${model} : ${formatShortGeminiReason(err)}, bascule sur le suivant...`);
          }
          break;
        }

        if (isNotFound) {
          if (cooldownMap) cooldownMap.set(model, Date.now() + 300000);
          if (hasNextModel) {
            console.info(`${logPrefix} ${model} : ${formatShortGeminiReason(err)}, bascule sur le suivant...`);
          }
          break;
        }

        if (isTimeout) {
          if (cooldownMap) cooldownMap.set(model, Date.now() + transientCooldownMs);
          if (hasNextModel) {
            console.info(`${logPrefix} ${model} : ${formatShortGeminiReason(err)}, bascule vers le repli...`);
          }
          break;
        }

        // En cas de 503 / surcharge sur le modèle principal : au maximum 1 nouvelle tentative courte
        if (isTransient && !fastFailoverOnTransient && attempt + 1 < modelAttempts) {
          console.info(`${logPrefix} ${model} : ${formatShortGeminiReason(err)}, 1 nouvelle tentative courte...`);
          continue;
        }

        if (isTransient) {
          if (cooldownMap) cooldownMap.set(model, Date.now() + transientCooldownMs);
          if (hasNextModel) {
            console.info(`${logPrefix} ${model} : ${formatShortGeminiReason(err)}, bascule automatique sur le suivant...`);
          }
          break;
        }

        if (cooldownMap) {
          cooldownMap.set(model, Date.now() + 30000);
        }

        if (hasNextModel) {
          console.info(`${logPrefix} ${model} : ${formatShortGeminiReason(err)}, essai du suivant...`);
        }
        break;
      }
    }
  }

  throw lastErr || new Error("Tous les modèles Gemini ont échoué.");
}
