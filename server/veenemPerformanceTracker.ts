/**
 * Système de Surveillance Technique et Contrôle des Performances de VEENEM
 * BlocMonde TV 26 (BMT26) — Ouagadougou, Burkina Faso
 * 
 * Mesure en temps réel :
 * - Temps avant première réponse (TTFT - Time To First Token)
 * - Temps total de réponse (Total Latency)
 * - Temps de réponse par fournisseur d'intelligence artificielle
 * - Taux de succès et erreurs API / backend
 * - Utilisation des ressources mémoire (RSS / Heap)
 * - Statistiques de téléversement des images (limite de 3, encodage)
 * - Taux de succès de la recherche web et mise en cache
 */

export interface LatencySample {
  timestamp: string;
  provider: string;
  model: string;
  ttftMs: number;
  totalMs: number;
  tokensCount: number;
  promptLength: number;
  success: boolean;
  questionType: string;
}

export interface PerformanceSnapshot {
  system: {
    uptimeSeconds: number;
    uptimeFormatted: string;
    nodeVersion: string;
    memoryRssMb: number;
    memoryHeapUsedMb: number;
    memoryHeapTotalMb: number;
    eventLoopLagMs: number;
    dbSizeMb: number;
    timestamp: string;
  };
  metrics: {
    totalRequests: number;
    successfulRequests: number;
    failedRequests: number;
    apiErrorsCount: number;
    backendErrorsCount: number;
    successRatePercent: number;
    averageTtftMs: number;
    minTtftMs: number;
    maxTtftMs: number;
    averageTotalResponseMs: number;
    minTotalResponseMs: number;
    maxTotalResponseMs: number;
    providerLatencies: Record<string, { avgMs: number; count: number; errorCount: number }>;
  };
  clientPerformance: {
    sampleCount: number;
    averageLoadTimeMs: number;
    minLoadTimeMs: number;
    maxLoadTimeMs: number;
    averageFcpMs: number;
    averageTtfbMs: number;
  };
  downloads: {
    failuresCount: number;
    recentFailures: Array<{ timestamp: string; kind: string; reason: string }>;
  };
  webSearch: {
    totalQueries: number;
    cachedQueries: number;
    cacheHitRatePercent: number;
    averageSearchLatencyMs: number;
    lastSearchLatencyMs: number;
  };
  imageUploads: {
    totalImagesProcessed: number;
    totalUploadSessions: number;
    uploadFailures: number;
    limitExceededRefusals: number;
  };
  recentSamples: LatencySample[];
  recentErrors: Array<{ timestamp: string; service: string; error: string }>;
}

class VeenemPerformanceTracker {
  private startTime = Date.now();
  private totalRequests = 0;
  private successfulRequests = 0;
  private failedRequests = 0;
  private apiErrorsCount = 0;
  private backendErrorsCount = 0;
  private ttftSamples: number[] = [];
  private totalDurationSamples: number[] = [];
  private providerStats: Record<string, { totalMs: number; count: number; errorCount: number }> = {};

  private clientLoadSamples: number[] = [];
  private clientFcpSamples: number[] = [];
  private clientTtfbSamples: number[] = [];

  private downloadFailuresCount = 0;
  private recentDownloadFailures: Array<{ timestamp: string; kind: string; reason: string }> = [];

  private eventLoopLagMs = 0;
  private lastLagTick = Date.now();

  private webSearchTotal = 0;
  private webSearchCached = 0;
  private webSearchDurations: number[] = [];
  private lastSearchLatencyMs = 0;

  private imagesProcessed = 0;
  private uploadSessions = 0;
  private uploadFailures = 0;
  private uploadRefusals = 0;

  private recentSamples: LatencySample[] = [];
  private recentErrors: Array<{ timestamp: string; service: string; error: string }> = [];

  constructor() {
    const interval = setInterval(() => {
      const now = Date.now();
      const drift = Math.max(0, now - this.lastLagTick - 10000);
      this.eventLoopLagMs = Math.round(drift);
      this.lastLagTick = now;
    }, 10000);
    if (typeof interval.unref === "function") {
      interval.unref();
    }
  }

  recordStreamStart(): { startTime: number } {
    return { startTime: Date.now() };
  }

  recordStreamComplete(data: {
    provider: string;
    model: string;
    ttftMs: number;
    totalMs: number;
    tokensCount: number;
    promptLength: number;
    questionType: string;
    success: boolean;
    error?: string;
  }) {
    this.totalRequests++;
    if (data.success) {
      this.successfulRequests++;
    } else {
      this.failedRequests++;
      if (data.error) {
        this.recordError(data.provider || "stream", data.error);
      }
    }

    if (data.ttftMs > 0) {
      this.ttftSamples.push(data.ttftMs);
      if (this.ttftSamples.length > 500) this.ttftSamples.shift();
    }

    if (data.totalMs > 0) {
      this.totalDurationSamples.push(data.totalMs);
      if (this.totalDurationSamples.length > 500) this.totalDurationSamples.shift();
    }

    const prov = data.provider || "gemini";
    if (!this.providerStats[prov]) {
      this.providerStats[prov] = { totalMs: 0, count: 0, errorCount: 0 };
    }
    this.providerStats[prov].count++;
    this.providerStats[prov].totalMs += data.totalMs;
    if (!data.success) {
      this.providerStats[prov].errorCount++;
    }

    const sample: LatencySample = {
      timestamp: new Date().toISOString(),
      provider: data.provider,
      model: data.model,
      ttftMs: Math.round(data.ttftMs),
      totalMs: Math.round(data.totalMs),
      tokensCount: data.tokensCount,
      promptLength: data.promptLength,
      success: data.success,
      questionType: data.questionType,
    };

    this.recentSamples.unshift(sample);
    if (this.recentSamples.length > 50) this.recentSamples.pop();
  }

  recordClientPageLoad(data: { loadTimeMs: number; fcpMs?: number; ttfbMs?: number }) {
    const load = Number(data.loadTimeMs);
    if (Number.isFinite(load) && load > 0 && load < 120000) {
      this.clientLoadSamples.push(Math.round(load));
      if (this.clientLoadSamples.length > 300) this.clientLoadSamples.shift();
    }
    const fcp = Number(data.fcpMs);
    if (Number.isFinite(fcp) && fcp > 0 && fcp < 120000) {
      this.clientFcpSamples.push(Math.round(fcp));
      if (this.clientFcpSamples.length > 300) this.clientFcpSamples.shift();
    }
    const ttfb = Number(data.ttfbMs);
    if (Number.isFinite(ttfb) && ttfb >= 0 && ttfb < 60000) {
      this.clientTtfbSamples.push(Math.round(ttfb));
      if (this.clientTtfbSamples.length > 300) this.clientTtfbSamples.shift();
    }
  }

  recordDownloadFailure(kind: string, reason: string) {
    this.downloadFailuresCount++;
    this.recentDownloadFailures.unshift({
      timestamp: new Date().toISOString(),
      kind: String(kind || "media").slice(0, 32),
      reason: String(reason || "Échec de téléchargement").slice(0, 200),
    });
    if (this.recentDownloadFailures.length > 20) {
      this.recentDownloadFailures.pop();
    }
  }

  recordWebSearch(durationMs: number, fromCache: boolean) {
    this.webSearchTotal++;
    if (fromCache) {
      this.webSearchCached++;
    } else {
      this.lastSearchLatencyMs = Math.max(0, Math.round(durationMs));
      this.webSearchDurations.push(this.lastSearchLatencyMs);
      if (this.webSearchDurations.length > 200) this.webSearchDurations.shift();
    }
  }

  recordImageUpload(imagesCount: number, success: boolean, refusal = false) {
    this.uploadSessions++;
    if (refusal) {
      this.uploadRefusals++;
      return;
    }
    if (success) {
      this.imagesProcessed += imagesCount;
    } else {
      this.uploadFailures++;
    }
  }

  recordError(service: string, error: string) {
    const svc = String(service || "backend").toLowerCase();
    if (/gemini|openai|claude|mistral|grok|cohere|perplexity|search|api/.test(svc)) {
      this.apiErrorsCount++;
    } else {
      this.backendErrorsCount++;
    }
    this.recentErrors.unshift({
      timestamp: new Date().toISOString(),
      service: String(service || "backend").slice(0, 48),
      error: String(error || "Erreur inconnue").slice(0, 300),
    });
    if (this.recentErrors.length > 30) this.recentErrors.pop();
  }

  getSnapshot(extra?: { dbSizeMb?: number }): PerformanceSnapshot {
    const mem = process.memoryUsage();
    const uptimeSec = Math.floor((Date.now() - this.startTime) / 1000);
    const hours = Math.floor(uptimeSec / 3600);
    const minutes = Math.floor((uptimeSec % 3600) / 60);
    const seconds = uptimeSec % 60;
    const uptimeFormatted = `${hours}h ${minutes}m ${seconds}s`;

    const avgTtft = this.ttftSamples.length
      ? Math.round(this.ttftSamples.reduce((a, b) => a + b, 0) / this.ttftSamples.length)
      : 0;
    const minTtft = this.ttftSamples.length ? Math.min(...this.ttftSamples) : 0;
    const maxTtft = this.ttftSamples.length ? Math.max(...this.ttftSamples) : 0;

    const avgTotal = this.totalDurationSamples.length
      ? Math.round(this.totalDurationSamples.reduce((a, b) => a + b, 0) / this.totalDurationSamples.length)
      : 0;
    const minTotal = this.totalDurationSamples.length ? Math.min(...this.totalDurationSamples) : 0;
    const maxTotal = this.totalDurationSamples.length ? Math.max(...this.totalDurationSamples) : 0;

    const avgLoad = this.clientLoadSamples.length
      ? Math.round(this.clientLoadSamples.reduce((a, b) => a + b, 0) / this.clientLoadSamples.length)
      : 0;
    const minLoad = this.clientLoadSamples.length ? Math.min(...this.clientLoadSamples) : 0;
    const maxLoad = this.clientLoadSamples.length ? Math.max(...this.clientLoadSamples) : 0;
    const avgFcp = this.clientFcpSamples.length
      ? Math.round(this.clientFcpSamples.reduce((a, b) => a + b, 0) / this.clientFcpSamples.length)
      : 0;
    const avgClientTtfb = this.clientTtfbSamples.length
      ? Math.round(this.clientTtfbSamples.reduce((a, b) => a + b, 0) / this.clientTtfbSamples.length)
      : 0;

    const providerLatencies: Record<string, { avgMs: number; count: number; errorCount: number }> = {};
    for (const [key, val] of Object.entries(this.providerStats)) {
      providerLatencies[key] = {
        avgMs: val.count ? Math.round(val.totalMs / val.count) : 0,
        count: val.count,
        errorCount: val.errorCount,
      };
    }

    const avgSearchLatency = this.webSearchDurations.length
      ? Math.round(this.webSearchDurations.reduce((a, b) => a + b, 0) / this.webSearchDurations.length)
      : 0;

    const cacheHitRate = this.webSearchTotal
      ? Math.round((this.webSearchCached / this.webSearchTotal) * 100)
      : 0;

    const successRate = this.totalRequests
      ? Math.round((this.successfulRequests / this.totalRequests) * 100)
      : 100;

    return {
      system: {
        uptimeSeconds: uptimeSec,
        uptimeFormatted,
        nodeVersion: process.version,
        memoryRssMb: Math.round(mem.rss / 1024 / 1024),
        memoryHeapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
        memoryHeapTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
        eventLoopLagMs: this.eventLoopLagMs,
        dbSizeMb: extra?.dbSizeMb ?? 0,
        timestamp: new Date().toISOString(),
      },
      metrics: {
        totalRequests: this.totalRequests,
        successfulRequests: this.successfulRequests,
        failedRequests: this.failedRequests,
        apiErrorsCount: this.apiErrorsCount,
        backendErrorsCount: this.backendErrorsCount,
        successRatePercent: successRate,
        averageTtftMs: avgTtft,
        minTtftMs: minTtft,
        maxTtftMs: maxTtft,
        averageTotalResponseMs: avgTotal,
        minTotalResponseMs: minTotal,
        maxTotalResponseMs: maxTotal,
        providerLatencies,
      },
      clientPerformance: {
        sampleCount: this.clientLoadSamples.length,
        averageLoadTimeMs: avgLoad,
        minLoadTimeMs: minLoad,
        maxLoadTimeMs: maxLoad,
        averageFcpMs: avgFcp,
        averageTtfbMs: avgClientTtfb,
      },
      downloads: {
        failuresCount: this.downloadFailuresCount,
        recentFailures: this.recentDownloadFailures,
      },
      webSearch: {
        totalQueries: this.webSearchTotal,
        cachedQueries: this.webSearchCached,
        cacheHitRatePercent: cacheHitRate,
        averageSearchLatencyMs: avgSearchLatency,
        lastSearchLatencyMs: this.lastSearchLatencyMs,
      },
      imageUploads: {
        totalImagesProcessed: this.imagesProcessed,
        totalUploadSessions: this.uploadSessions,
        uploadFailures: this.uploadFailures,
        limitExceededRefusals: this.uploadRefusals,
      },
      recentSamples: this.recentSamples,
      recentErrors: this.recentErrors,
    };
  }
}

export const performanceTracker = new VeenemPerformanceTracker();
