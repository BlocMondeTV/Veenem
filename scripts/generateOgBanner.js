import fs from "fs";
import path from "path";
import sharp from "sharp";

const svgBanner = `
<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <!-- Background Gradient -->
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0c0a09"/>
      <stop offset="50%" stop-color="#1c1917"/>
      <stop offset="100%" stop-color="#0c0a09"/>
    </linearGradient>

    <!-- Gold Gradients -->
    <linearGradient id="goldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFF385"/>
      <stop offset="40%" stop-color="#FCD116"/>
      <stop offset="100%" stop-color="#D9A000"/>
    </linearGradient>

    <linearGradient id="redGlow" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#EF2B2D" stop-opacity="0.8"/>
      <stop offset="100%" stop-color="#EF2B2D" stop-opacity="0"/>
    </linearGradient>

    <linearGradient id="greenGlow" x1="100%" y1="100%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#009E49" stop-opacity="0.8"/>
      <stop offset="100%" stop-color="#009E49" stop-opacity="0"/>
    </linearGradient>

    <!-- Radial ambient glows -->
    <radialGradient id="redSphere" cx="15%" cy="20%" r="50%">
      <stop offset="0%" stop-color="#EF2B2D" stop-opacity="0.25"/>
      <stop offset="100%" stop-color="#EF2B2D" stop-opacity="0"/>
    </radialGradient>

    <radialGradient id="greenSphere" cx="85%" cy="80%" r="50%">
      <stop offset="0%" stop-color="#009E49" stop-opacity="0.25"/>
      <stop offset="100%" stop-color="#009E49" stop-opacity="0"/>
    </radialGradient>

    <radialGradient id="goldSphere" cx="50%" cy="50%" r="40%">
      <stop offset="0%" stop-color="#FCD116" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#FCD116" stop-opacity="0"/>
    </radialGradient>

    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="12" stdDeviation="16" flood-color="#000000" flood-opacity="0.6"/>
    </filter>
  </defs>

  <!-- Deep Base -->
  <rect width="1200" height="630" fill="url(#bgGrad)"/>
  <rect width="1200" height="630" fill="url(#redSphere)"/>
  <rect width="1200" height="630" fill="url(#greenSphere)"/>
  <rect width="1200" height="630" fill="url(#goldSphere)"/>

  <!-- Top Accent Line (Burkina Faso Red & Green) -->
  <rect x="0" y="0" width="600" height="8" fill="#EF2B2D"/>
  <rect x="600" y="0" width="600" height="8" fill="#009E49"/>

  <!-- Subtle Grid Lines -->
  <g opacity="0.07" stroke="#ffffff" stroke-width="1">
    <line x1="0" y1="126" x2="1200" y2="126"/>
    <line x1="0" y1="252" x2="1200" y2="252"/>
    <line x1="0" y1="378" x2="1200" y2="378"/>
    <line x1="0" y1="504" x2="1200" y2="504"/>
    <line x1="240" y1="0" x2="240" y2="630"/>
    <line x1="480" y1="0" x2="480" y2="630"/>
    <line x1="720" y1="0" x2="720" y2="630"/>
    <line x1="960" y1="0" x2="960" y2="630"/>
  </g>

  <!-- Left Side: Official Emblem (Radius 150 at cx=240, cy=315) -->
  <g transform="translate(190, 315)" filter="url(#shadow)">
    <!-- Outer Gold Ring -->
    <circle cx="0" cy="0" r="148" fill="none" stroke="url(#goldGrad)" stroke-width="8"/>
    <circle cx="0" cy="0" r="142" fill="#1c1917"/>

    <!-- Flag Halves -->
    <clipPath id="emblemClip">
      <circle cx="0" cy="0" r="140"/>
    </clipPath>
    <g clip-path="url(#emblemClip)">
      <rect x="-150" y="-150" width="300" height="150" fill="#EF2B2D"/>
      <rect x="-150" y="0" width="300" height="150" fill="#009E49"/>
      <line x1="-150" y1="0" x2="150" y2="0" stroke="rgba(0,0,0,0.15)" stroke-width="2"/>
    </g>

    <!-- Center Burkina Faso Gold Star -->
    <polygon points="
      0,-55 
      16,-15 
      58,-14 
      24,11 
      37,52 
      0,27 
      -37,52 
      -24,11 
      -58,-14 
      -16,-15" 
      fill="url(#goldGrad)" 
      stroke="#B8860B" 
      stroke-width="2"
      filter="url(#shadow)"
    />

    <!-- Emblem Ribbon -->
    <rect x="-110" y="85" width="220" height="34" rx="17" fill="#1c1917" stroke="url(#goldGrad)" stroke-width="2.5"/>
    <text x="0" y="108" font-family="system-ui, -apple-system, sans-serif" font-weight="900" font-size="12" fill="#FFFFFF" text-anchor="middle" letter-spacing="2">BLOCMONDE TV 26</text>
  </g>

  <!-- Right Side: Branded Typography & Identity -->
  <g transform="translate(420, 0)">
    <!-- Institution Badge -->
    <rect x="0" y="100" width="450" height="38" rx="19" fill="#1c1917" stroke="rgba(252, 209, 22, 0.4)" stroke-width="1.5"/>
    <text x="20" y="125" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="800" fill="#FCD116" letter-spacing="1.5">
      🇧🇫 BLOCMONDE TV 26 • OUAGADOUGOU (BURKINA FASO)
    </text>

    <!-- Main Title: VEENEM -->
    <text x="0" y="235" font-family="system-ui, -apple-system, sans-serif" font-size="94" font-weight="950" fill="#FFFFFF" letter-spacing="-1">
      VEENEM
    </text>
    <text x="440" y="235" font-family="system-ui, -apple-system, sans-serif" font-size="94" font-weight="950" fill="url(#goldGrad)" letter-spacing="-1">
      .AI
    </text>

    <!-- Subtitle / Motto -->
    <text x="0" y="295" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="700" fill="#FCD116">
      L'intelligence au service de l'information.
    </text>

    <!-- Official Description -->
    <text x="0" y="345" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="500" fill="#D6D3D1">
      Plateforme officielle d'information et d'intelligence artificielle souveraine.
    </text>
    <text x="0" y="375" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="400" fill="#A8A29E">
      Actualités vérifiées en temps réel • Confédération de l'AES • Fact-Checking certifié.
    </text>

    <!-- Feature Tags -->
    <g transform="translate(0, 420)">
      <!-- Tag 1 -->
      <rect x="0" y="0" width="180" height="38" rx="12" fill="rgba(239, 43, 45, 0.15)" stroke="#EF2B2D" stroke-width="1.2"/>
      <text x="90" y="24" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="700" fill="#FF7072" text-anchor="middle">
        ★ Fact-Checking
      </text>

      <!-- Tag 2 -->
      <rect x="195" y="0" width="180" height="38" rx="12" fill="rgba(0, 158, 73, 0.15)" stroke="#009E49" stroke-width="1.2"/>
      <text x="285" y="24" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="700" fill="#4ADE80" text-anchor="middle">
        ● Direct AES &amp; Sahel
      </text>

      <!-- Tag 3 -->
      <rect x="390" y="0" width="220" height="38" rx="12" fill="rgba(252, 209, 22, 0.15)" stroke="#FCD116" stroke-width="1.2"/>
      <text x="500" y="24" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="700" fill="#FCD116" text-anchor="middle">
        ◆ Multi-IA Souveraine
      </text>
    </g>

    <!-- Footer Identity Bar -->
    <g transform="translate(0, 520)">
      <line x1="0" y1="0" x2="720" y2="0" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>
      <text x="0" y="30" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="700" fill="#E7E5E4">
        VEENEM — BLOCMONDE TV 26
      </text>
      <text x="240" y="30" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="500" fill="#A8A29E">
        • « Patriotisme à vie 🇧🇫 »
      </text>
      <text x="440" y="30" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="600" fill="#FCD116">
        • Ouagadougou, Burkina Faso
      </text>
    </g>
  </g>

  <!-- Bottom Accent Line -->
  <rect x="0" y="622" width="600" height="8" fill="#EF2B2D"/>
  <rect x="600" y="622" width="600" height="8" fill="#009E49"/>
</svg>
`;

async function generate() {
  const publicDir = path.join(process.cwd(), "public");
  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }

  const svgBuffer = Buffer.from(svgBanner.trim());

  // Generate 1200x630 PNG
  await sharp(svgBuffer)
    .resize(1200, 630)
    .png({ quality: 95, compressionLevel: 8 })
    .toFile(path.join(publicDir, "veenem-og-banner.png"));

  await sharp(svgBuffer)
    .resize(1200, 630)
    .png({ quality: 95, compressionLevel: 8 })
    .toFile(path.join(publicDir, "og-image.png"));

  console.log("Successfully generated /public/veenem-og-banner.png and /public/og-image.png (1200x630)");
}

generate().catch(console.error);
