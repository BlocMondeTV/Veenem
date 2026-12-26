/**
 * SERVICE MÉTÉO RÉEL & DYNAMIQUE — VEENEM 10/10
 * Source publique officielle sans clé API : Open-Meteo (geocoding-api.open-meteo.com & api.open-meteo.com).
 * Règle absolue : ZÉRO donnée météorologique inventée ou simulée.
 * Cache mémoire intelligent de 5 minutes pour préserver les connexions faibles (BF/AES).
 */

export interface RealWeatherAlert {
  level: "info" | "vigilance" | "alerte";
  title: string;
  description: string;
}

export interface RealWeatherReport {
  success: true;
  location: {
    name: string;
    admin1?: string;
    country?: string;
    latitude: number;
    longitude: number;
    timezone: string;
  };
  current: {
    observedAt: string;
    temperatureC: number | null;
    humidityPercent: number | null;
    precipitationMm: number | null;
    windSpeedKmh: number | null;
    windDirectionDeg: number | null;
    windDirectionLabel: string;
    weatherCode: number | null;
    conditionLabel: string;
  };
  hourly: Array<{
    time: string;
    temperatureC: number | null;
    humidityPercent: number | null;
    precipitationMm: number | null;
    precipitationProbabilityPercent: number | null;
    windSpeedKmh: number | null;
    weatherCode: number | null;
    conditionLabel: string;
  }>;
  daily: Array<{
    date: string;
    tempMinC: number | null;
    tempMaxC: number | null;
    precipitationSumMm: number | null;
    precipitationProbabilityMaxPercent: number | null;
    windSpeedMaxKmh: number | null;
    weatherCode: number | null;
    conditionLabel: string;
  }>;
  alerts: RealWeatherAlert[];
  source: string;
  sourceUrl: string;
  updatedAt: string;
  cached: boolean;
}

const WEATHER_CACHE = new Map<string, { expiresAt: number; data: RealWeatherReport }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

export function wmoCodeToFrench(code: number | null | undefined): string {
  if (code === null || code === undefined || !Number.isFinite(Number(code))) return "Non communiqué";
  const c = Number(code);
  if (c === 0) return "Ciel dégagé";
  if (c === 1) return "Généralement dégagé";
  if (c === 2) return "Partiellement nuageux";
  if (c === 3) return "Couvert";
  if (c === 45 || c === 48) return "Brouillard ou brume";
  if (c >= 51 && c <= 57) return "Bruine";
  if (c >= 61 && c <= 65) return "Pluie";
  if (c >= 66 && c <= 67) return "Pluie verglaçante";
  if (c >= 71 && c <= 77) return "Neige";
  if (c >= 80 && c <= 82) return "Averses de pluie";
  if (c === 85 || c === 86) return "Averses de neige";
  if (c === 95) return "Orage";
  if (c === 96 || c === 99) return "Orage violent avec grêle";
  return `Conditions WMO ${c}`;
}

export function windDegreesToCardinal(deg: number | null | undefined): string {
  if (deg === null || deg === undefined || !Number.isFinite(Number(deg))) return "N/D";
  const dirs = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
  const idx = Math.round(((Number(deg) % 360) + 360) % 360 / 45) % 8;
  return dirs[idx];
}

function numOrNull(v: unknown): number | null {
  const n = Number(v);
  return v !== null && v !== undefined && Number.isFinite(n) ? n : null;
}

function deriveWeatherAlerts(report: {
  currentTemp: number | null;
  currentWind: number | null;
  currentCode: number | null;
  todayPrecip: number | null;
  todayTempMax: number | null;
}): RealWeatherAlert[] {
  const alerts: RealWeatherAlert[] = [];
  if ((report.currentTemp !== null && report.currentTemp >= 40) || (report.todayTempMax !== null && report.todayTempMax >= 41)) {
    alerts.push({
      level: "alerte",
      title: "Forte chaleur",
      description: `Température élevée relevée/prévue (max ${report.todayTempMax ?? report.currentTemp} °C). Hydratation régulière recommandée.`,
    });
  }
  if (report.currentWind !== null && report.currentWind >= 50) {
    alerts.push({
      level: "vigilance",
      title: "Vent fort",
      description: `Vitesse du vent élevée (${report.currentWind} km/h). Prudence face à la poussière et aux chutes d'objets.`,
    });
  }
  if (report.todayPrecip !== null && report.todayPrecip >= 20) {
    alerts.push({
      level: "vigilance",
      title: "Fortes pluies attendues",
      description: `Cumul journalier prévu de ${report.todayPrecip} mm. Risque de ruissellement localisé.`,
    });
  }
  if (report.currentCode !== null && report.currentCode >= 95) {
    alerts.push({
      level: "alerte",
      title: "Activité orageuse",
      description: `${wmoCodeToFrench(report.currentCode)} signalé sur la zone.`,
    });
  }
  return alerts;
}

export async function getRealWeatherForecast(params: {
  city?: string;
  lat?: number;
  lon?: number;
  days?: number;
}): Promise<RealWeatherReport> {
  let lat = numOrNull(params.lat);
  let lon = numOrNull(params.lon);
  let locName = (params.city || "").trim();
  let admin1: string | undefined;
  let country: string | undefined;

  if (lat === null || lon === null) {
    if (!locName) {
      throw Object.assign(new Error("Veuillez préciser une ville ou des coordonnées valides."), { statusCode: 400 });
    }
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(locName)}&count=1&language=fr&format=json`;
    const geoRes = await fetch(geoUrl, { signal: AbortSignal.timeout(8000) });
    if (!geoRes.ok) {
      throw Object.assign(new Error(`Service de géocodage Open-Meteo indisponible (HTTP ${geoRes.status}).`), { statusCode: 502 });
    }
    const geoJson: any = await geoRes.json();
    const first = Array.isArray(geoJson?.results) ? geoJson.results[0] : null;
    if (!first || typeof first.latitude !== "number" || typeof first.longitude !== "number") {
      throw Object.assign(new Error(`Lieu introuvable pour « ${locName} ».`), { statusCode: 404 });
    }
    lat = first.latitude;
    lon = first.longitude;
    locName = first.name || locName;
    admin1 = first.admin1 || undefined;
    country = first.country || undefined;
  } else {
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      throw Object.assign(new Error("Coordonnées géographiques invalides."), { statusCode: 400 });
    }
    if (!locName) locName = `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
  }

  const resolvedLat = lat as number;
  const resolvedLon = lon as number;
  const days = Math.min(7, Math.max(1, Math.floor(Number(params.days) || 5)));
  const cacheKey = `${resolvedLat.toFixed(2)}_${resolvedLon.toFixed(2)}_${days}`;
  const cachedEntry = WEATHER_CACHE.get(cacheKey);
  if (cachedEntry && cachedEntry.expiresAt > Date.now()) {
    return { ...cachedEntry.data, cached: true };
  }

  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${resolvedLat}&longitude=${resolvedLon}` +
    `&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,weather_code` +
    `&hourly=temperature_2m,relative_humidity_2m,precipitation,precipitation_probability,wind_speed_10m,weather_code` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max` +
    `&forecast_days=${days}&timezone=auto`;

  const wRes = await fetch(forecastUrl, { signal: AbortSignal.timeout(9000) });
  if (!wRes.ok) {
    throw Object.assign(new Error(`Service météo Open-Meteo indisponible (HTTP ${wRes.status}).`), { statusCode: 502 });
  }
  const wJson: any = await wRes.json();

  const cur = wJson?.current || {};
  const hourlyRaw = wJson?.hourly || {};
  const dailyRaw = wJson?.daily || {};

  const hourlyTimes: string[] = Array.isArray(hourlyRaw.time) ? hourlyRaw.time : [];
  const hourly = hourlyTimes.slice(0, 24).map((t, i) => ({
    time: t,
    temperatureC: numOrNull(hourlyRaw.temperature_2m?.[i]),
    humidityPercent: numOrNull(hourlyRaw.relative_humidity_2m?.[i]),
    precipitationMm: numOrNull(hourlyRaw.precipitation?.[i]),
    precipitationProbabilityPercent: numOrNull(hourlyRaw.precipitation_probability?.[i]),
    windSpeedKmh: numOrNull(hourlyRaw.wind_speed_10m?.[i]),
    weatherCode: numOrNull(hourlyRaw.weather_code?.[i]),
    conditionLabel: wmoCodeToFrench(hourlyRaw.weather_code?.[i]),
  }));

  const dailyDates: string[] = Array.isArray(dailyRaw.time) ? dailyRaw.time : [];
  const daily = dailyDates.map((d, i) => ({
    date: d,
    tempMinC: numOrNull(dailyRaw.temperature_2m_min?.[i]),
    tempMaxC: numOrNull(dailyRaw.temperature_2m_max?.[i]),
    precipitationSumMm: numOrNull(dailyRaw.precipitation_sum?.[i]),
    precipitationProbabilityMaxPercent: numOrNull(dailyRaw.precipitation_probability_max?.[i]),
    windSpeedMaxKmh: numOrNull(dailyRaw.wind_speed_10m_max?.[i]),
    weatherCode: numOrNull(dailyRaw.weather_code?.[i]),
    conditionLabel: wmoCodeToFrench(dailyRaw.weather_code?.[i]),
  }));

  const currentTemp = numOrNull(cur.temperature_2m);
  const currentWind = numOrNull(cur.wind_speed_10m);
  const currentCode = numOrNull(cur.weather_code);
  const alerts = deriveWeatherAlerts({
    currentTemp,
    currentWind,
    currentCode,
    todayPrecip: daily[0]?.precipitationSumMm ?? null,
    todayTempMax: daily[0]?.tempMaxC ?? null,
  });

  const report: RealWeatherReport = {
    success: true,
    location: {
      name: locName,
      admin1,
      country,
      latitude: resolvedLat,
      longitude: resolvedLon,
      timezone: String(wJson?.timezone || "UTC"),
    },
    current: {
      observedAt: String(cur.time || new Date().toISOString()),
      temperatureC: currentTemp,
      humidityPercent: numOrNull(cur.relative_humidity_2m),
      precipitationMm: numOrNull(cur.precipitation),
      windSpeedKmh: currentWind,
      windDirectionDeg: numOrNull(cur.wind_direction_10m),
      windDirectionLabel: windDegreesToCardinal(cur.wind_direction_10m),
      weatherCode: currentCode,
      conditionLabel: wmoCodeToFrench(currentCode),
    },
    hourly,
    daily,
    alerts,
    source: "Open-Meteo (open-meteo.com)",
    sourceUrl: "https://open-meteo.com/",
    updatedAt: new Date().toISOString(),
    cached: false,
  };

  WEATHER_CACHE.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: report });
  if (WEATHER_CACHE.size > 100) {
    const now = Date.now();
    for (const [k, v] of WEATHER_CACHE.entries()) {
      if (v.expiresAt <= now) WEATHER_CACHE.delete(k);
    }
  }
  return report;
}

/**
 * Détecte si un message utilisateur demande la météo d'une ville précise.
 */
export function detectWeatherQueryCity(message: string): string | null {
  const clean = String(message || "").trim();
  if (!/(?:météo|meteo|température|temperature|prévisions?\s+météo|pluie\s+aujourd'hui|quel\s+temps\s+fait(?:-il|\s+il)?)/i.test(clean)) {
    return null;
  }
  const match = clean.match(/(?:^|\s)(?:à|a|sur|pour|de|d'|au|en)\s+([A-ZÀ-Ÿa-zà-ÿ][A-ZÀ-Ÿa-zà-ÿ\s'-]{1,32}?)(?:\s*[?.!,]|$|\s+(?:aujourd'hui|demain|cette\s+semaine|actuellement))/i);
  if (match && match[1]) {
    const candidate = match[1].trim();
    if (!/^(la|le|les|ce|cet|cette|mon|ma|aujourd'hui|demain|il)$/i.test(candidate)) {
      return candidate;
    }
  }
  if (/ouaga/i.test(clean)) return "Ouagadougou";
  if (/bobo/i.test(clean)) return "Bobo-Dioulasso";
  if (/bamako/i.test(clean)) return "Bamako";
  if (/niamey/i.test(clean)) return "Niamey";
  return null;
}

export function formatWeatherReplyFrench(report: RealWeatherReport): string {
  const place = [report.location.name, report.location.country].filter(Boolean).join(", ");
  const lines = [
    `### Météo réelle — ${place}`,
    `- **Conditions actuelles** : ${report.current.conditionLabel} (${report.current.observedAt})`,
    `- **Température** : ${report.current.temperatureC !== null ? `${report.current.temperatureC} °C` : "N/D"}`,
    `- **Humidité** : ${report.current.humidityPercent !== null ? `${report.current.humidityPercent} %` : "N/D"}`,
    `- **Vent** : ${report.current.windSpeedKmh !== null ? `${report.current.windSpeedKmh} km/h` : "N/D"} (${report.current.windDirectionLabel})`,
    `- **Précipitations actuelles** : ${report.current.precipitationMm !== null ? `${report.current.precipitationMm} mm` : "N/D"}`,
  ];
  if (report.daily.length > 0) {
    lines.push("", "**Prévisions sur plusieurs jours :**");
    for (const d of report.daily.slice(0, 5)) {
      lines.push(
        `- ${d.date} : ${d.conditionLabel}, ${d.tempMinC ?? "?"}°C / ${d.tempMaxC ?? "?"}°C, pluie ${d.precipitationSumMm ?? 0} mm (${d.precipitationProbabilityMaxPercent ?? 0}%)`
      );
    }
  }
  if (report.alerts.length > 0) {
    lines.push("", "**Alertes météorologiques :**");
    for (const a of report.alerts) {
      lines.push(`- [${a.level.toUpperCase()}] ${a.title} : ${a.description}`);
    }
  }
  lines.push(
    "",
    `*Source : ${report.source} • Mise à jour : ${new Date(report.updatedAt).toLocaleString("fr-FR", { timeZone: report.location.timezone })}*`
  );
  return lines.join("\n");
}
