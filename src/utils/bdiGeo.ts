// Utilitaires géographiques réels (DD / DMS / Haversine / GeoJSON / NASA GIBS date)

export interface ActiveGeoPoint {
  name: string;
  country?: string;
  countryCode?: string;
  admin1?: string;
  timezone?: string;
  lat: number;
  lon: number;
  source: "geocoding" | "gps" | "event" | "region";
  accuracyM?: number | null;
  altitudeM?: number | null;
  headingDeg?: number | null;
  speedMs?: number | null;
}

export function getActivePointSourceLabel(source: ActiveGeoPoint["source"]): string {
  switch (source) {
    case "geocoding":
      return "Géocodage";
    case "gps":
      return "Position GPS";
    case "event":
      return "Incident sélectionné";
    case "region":
      return "Chef-lieu régional";
    default:
      return "Sélection manuelle";
  }
}

export function formatDD(lat: number, lon: number): string {
  return `${lat.toFixed(5)}°, ${lon.toFixed(5)}°`;
}

function toDmsPart(val: number, pos: string, neg: string): string {
  const dir = val >= 0 ? pos : neg;
  const abs = Math.abs(val);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = (minFloat - min) * 60;
  return `${deg}°${String(min).padStart(2, "0")}'${sec.toFixed(1).padStart(4, "0")}"${dir}`;
}

export function formatDMS(lat: number, lon: number): string {
  return `${toDmsPart(lat, "N", "S")} ${toDmsPart(lon, "E", "W")}`;
}

export function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getUtcYesterdayIsoDate(): string {
  return getUtcDaysAgoIsoDate(1);
}

export function getUtcDaysAgoIsoDate(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function formatFrenchDateFromIso(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function buildPointGeoJson(point: ActiveGeoPoint): string {
  return JSON.stringify(
    {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: {
            type: "Point",
            coordinates: [Number(point.lon.toFixed(6)), Number(point.lat.toFixed(6))],
          },
          properties: {
            name: point.name,
            country: point.country || null,
            admin1: point.admin1 || null,
            source: point.source,
            accuracyM: point.accuracyM ?? null,
            altitudeM: point.altitudeM ?? null,
            exportedAtUtc: new Date().toISOString(),
          },
        },
      ],
    },
    null,
    2
  );
}

export function weatherCodeToLabel(code: number | null | undefined): string {
  if (typeof code !== "number") return "Indéterminé";
  if (code === 0) return "Ciel dégagé";
  if (code === 1) return "Principalement dégagé";
  if (code === 2) return "Partiellement nuageux";
  if (code === 3) return "Couvert";
  if (code === 45 || code === 48) return "Brouillard / brume";
  if (code >= 51 && code <= 57) return "Bruine";
  if (code >= 61 && code <= 67) return "Pluie";
  if (code >= 71 && code <= 77) return "Précipitations solides";
  if (code >= 80 && code <= 82) return "Averses";
  if (code >= 95 && code <= 99) return "Orage";
  return `Code WMO ${code}`;
}

export function bdiProxyUrl(upstreamUrl: string): string {
  return `/api/bdi-proxy?url=${encodeURIComponent(upstreamUrl)}`;
}

export const SUPABASE_BDI_SQL_SCHEMA = `-- Schéma SQL Supabase prêt à exécuter pour BDI ALERT & BDI CONNECT (Realtime + RLS)
create table if not exists public.bdi_custom_alerts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null,
  priority text not null check (priority in ('INFO','VIGILANCE','URGENT','CRITIQUE')),
  lat double precision,
  lon double precision,
  region_name text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.bdi_custom_alerts enable row level security;
create policy "bdi_alerts_read_all_auth" on public.bdi_custom_alerts for select using (auth.role() = 'authenticated');
create policy "bdi_alerts_insert_auth" on public.bdi_custom_alerts for insert with check (auth.uid() = created_by);

create table if not exists public.bdi_e2ee_messages (
  id uuid primary key default gen_random_uuid(),
  channel text not null default 'coordination-e2ee',
  sender_id uuid references auth.users(id) not null,
  sender_fingerprint text not null,
  sender_public_key_jwk jsonb not null,
  recipient_public_key_jwk jsonb,
  algorithm text not null default 'ECDH-P256+AES-GCM-256',
  iv_base64 text not null,
  ciphertext_base64 text not null,
  created_at timestamptz not null default now()
);
alter table public.bdi_e2ee_messages enable row level security;
create policy "bdi_e2ee_read_auth" on public.bdi_e2ee_messages for select using (auth.role() = 'authenticated');
create policy "bdi_e2ee_insert_own" on public.bdi_e2ee_messages for insert with check (auth.uid() = sender_id);

-- Activez Realtime dans Supabase Dashboard -> Database -> Publications -> supabase_realtime
alter publication supabase_realtime add table public.bdi_custom_alerts;
alter publication supabase_realtime add table public.bdi_e2ee_messages;`;
