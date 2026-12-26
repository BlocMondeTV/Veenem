import type { BurkinaRegionInfo } from "../types/bdi";

// ============================================================
// RÉFÉRENTIEL DES 17 RÉGIONS OFFICIELLES DU BURKINA FASO (2025)
// 47 provinces · 350 départements
// ============================================================
export const BURKINA_17_REGIONS: BurkinaRegionInfo[] = [
  { id: "bankui", name: "Bankui", formerName: "ex-Boucle du Mouhoun, partie", capital: "Dédougou", lat: 12.4634, lng: -3.4608 },
  { id: "djoro", name: "Djôrô", formerName: "ex-Sud-Ouest", capital: "Gaoua", lat: 10.3333, lng: -3.1833 },
  { id: "goulmou", name: "Goulmou", formerName: "ex-Est, partie", capital: "Fada N'Gourma", lat: 12.0616, lng: 0.3584 },
  { id: "guiriko", name: "Guiriko", formerName: "ex-Hauts-Bassins", capital: "Bobo-Dioulasso", lat: 11.1771, lng: -4.2979 },
  { id: "kadiogo", name: "Kadiogo", formerName: "ex-Centre", capital: "Ouagadougou", lat: 12.3714, lng: -1.5197 },
  { id: "kuilse", name: "Kuilsé", formerName: "ex-Centre-Nord", capital: "Kaya", lat: 13.0917, lng: -1.0844 },
  { id: "liptako", name: "Liptako", formerName: "ex-Sahel, partie", capital: "Dori", lat: 14.0354, lng: -0.0345 },
  { id: "nakambe", name: "Nakambé", formerName: "ex-Centre-Est", capital: "Tenkodogo", lat: 11.78, lng: -0.3697 },
  { id: "nando", name: "Nando", formerName: "ex-Centre-Ouest", capital: "Koudougou", lat: 12.2526, lng: -2.3627 },
  { id: "nazinon", name: "Nazinon", formerName: "ex-Centre-Sud", capital: "Manga", lat: 11.6636, lng: -1.0731 },
  { id: "oubri", name: "Oubri", formerName: "ex-Plateau-Central", capital: "Ziniaré", lat: 12.5819, lng: -1.2971 },
  { id: "sirba", name: "Sirba", formerName: "nouvelle région", capital: "Bogandé", lat: 12.9714, lng: -0.1492, isNew2025: true },
  { id: "soum", name: "Soum", formerName: "nouvelle région", capital: "Djibo", lat: 14.0994, lng: -1.6256, isNew2025: true },
  { id: "sourou", name: "Sourou", formerName: "nouvelle région", capital: "Tougan", lat: 13.0725, lng: -3.0694, isNew2025: true },
  { id: "tannounyan", name: "Tannounyan", formerName: "ex-Cascades", capital: "Banfora", lat: 10.6333, lng: -4.7667 },
  { id: "tapoa", name: "Tapoa", formerName: "nouvelle région", capital: "Diapaga", lat: 12.0731, lng: 1.7884, isNew2025: true },
  { id: "yaadga", name: "Yaadga", formerName: "ex-Nord", capital: "Ouahigouya", lat: 13.5828, lng: -2.4216 },
];

export const OUAGADOUGOU_REF = {
  name: "Ouagadougou",
  region: "Kadiogo (ex-Centre)",
  country: "Burkina Faso",
  lat: 12.3714,
  lon: -1.5197,
};

// Codes ISO 3166-1 alpha-2 prioritaires (Burkina Faso puis AES / Afrique de l'Ouest)
const PINNED_COUNTRY_CODES = ["BF", "ML", "NE", "CI", "GH", "TG", "BJ", "SN"] as const;

const ALL_ISO_COUNTRY_CODES = [
  "AF","ZA","AL","DZ","DE","AD","AO","AG","SA","AR","AM","AU","AT","AZ","BS","BH","BD","BB","BE","BZ",
  "BJ","BT","BY","BO","BA","BW","BR","BN","BG","BF","BI","KH","CM","CA","CV","CL","CN","CY","CO","KM",
  "CG","CD","KP","KR","CR","CI","HR","CU","DK","DJ","DM","EG","AE","EC","ER","ES","EE","SZ","US","ET",
  "FJ","FI","FR","GA","GM","GE","GH","GR","GD","GT","GN","GQ","GW","GY","HT","HN","HU","IN","ID","IQ",
  "IR","IE","IS","IL","IT","JM","JP","JO","KZ","KE","KG","KI","KW","LA","LS","LV","LB","LR","LY","LI",
  "LT","LU","MK","MG","MY","MW","MV","ML","MT","MA","MH","MU","MR","MX","FM","MD","MC","MN","ME","MZ",
  "MM","NA","NR","NP","NI","NE","NG","NO","NZ","OM","UG","UZ","PK","PW","PS","PA","PG","PY","NL","PE",
  "PH","PL","PT","QA","CF","DO","CZ","RO","GB","RU","RW","KN","LC","VC","SV","WS","ST","SN","RS","SC",
  "SL","SG","SK","SI","SO","SD","SS","LK","SE","CH","SR","SY","TJ","TZ","TD","TH","TL","TG","TO","TT",
  "TN","TM","TR","TV","UA","UY","VU","VA","VE","VN","YE","ZM","ZW",
];

export interface CountryOption {
  code: string;
  name: string;
  group: "prioritaire" | "monde";
}

let cachedCountries: CountryOption[] | null = null;

export function getWorldCountriesFr(): CountryOption[] {
  if (cachedCountries) return cachedCountries;
  let displayNames: Intl.DisplayNames | null = null;
  try {
    displayNames = new Intl.DisplayNames(["fr"], { type: "region" });
  } catch {
    displayNames = null;
  }

  const labelFor = (code: string) => {
    try {
      return displayNames?.of(code) || code;
    } catch {
      return code;
    }
  };

  const pinnedSet = new Set<string>(PINNED_COUNTRY_CODES);
  const pinned: CountryOption[] = PINNED_COUNTRY_CODES.map((code) => ({
    code,
    name: code === "BF" ? "Burkina Faso" : labelFor(code),
    group: "prioritaire",
  }));

  const rest: CountryOption[] = ALL_ISO_COUNTRY_CODES.filter((c) => !pinnedSet.has(c))
    .map((code) => ({
      code,
      name: labelFor(code),
      group: "monde" as const,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));

  cachedCountries = [...pinned, ...rest];
  return cachedCountries;
}

export function isBurkinaOrNearRegion(lat: number, lon: number): boolean {
  // Emprise élargie couvrant le Burkina Faso et ses zones limitrophes immédiates (AES / golfe de Guinée nord)
  return lat >= 7.0 && lat <= 17.5 && lon >= -8.0 && lon <= 5.0;
}

export function isWestAfricaRegion(lat: number, lon: number): boolean {
  return lat >= 3.5 && lat <= 25.0 && lon >= -18.0 && lon <= 16.0;
}

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function csvEscape(val: unknown): string {
  const s = String(val ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

export async function sha256HexBrowser(text: string): Promise<string> {
  if (typeof window !== "undefined" && window.crypto?.subtle) {
    const buf = new TextEncoder().encode(text);
    const digest = await window.crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return "indisponible-hors-https";
}
