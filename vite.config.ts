import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

interface OfficialVersionManifest {
  version: string;
  displayVersion: string;
  channel: string;
  releaseId: string;
  releaseDate: string;
  publishedAt: string;
  title: string;
  summary: string;
}

function loadOfficialVersion(): OfficialVersionManifest {
  const filePath = path.resolve(process.cwd(), 'shared/officialVersion.json');
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw) as OfficialVersionManifest;
}

function createVeenemReleaseSyncPlugin(official: OfficialVersionManifest, buildId: string): Plugin {
  const safeCacheTag = `${official.displayVersion}-${buildId}`.replace(/[^a-zA-Z0-9._-]/g, '-');

  return {
    name: 'veenem-release-sync',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(process.cwd(), 'dist');
      if (!fs.existsSync(distDir)) return;

      // 1. Générer dist/version.json officiel synchronisé avec le build
      const versionPayload = {
        version: official.version,
        displayVersion: official.displayVersion,
        buildId,
        channel: official.channel,
        releaseId: official.releaseId,
        releaseDate: official.releaseDate,
        publishedAt: new Date().toISOString(),
        title: official.title,
        summary: official.summary,
      };
      fs.writeFileSync(
        path.join(distDir, 'version.json'),
        JSON.stringify(versionPayload, null, 2),
        'utf8'
      );

      // 2. Injecter la version et le buildId uniques dans dist/sw.js (UNIQUE Service Worker de production, Web Push conservé)
      const publicSwPath = path.resolve(process.cwd(), 'public/sw.js');
      const distSwPath = path.join(distDir, 'sw.js');
      if (fs.existsSync(publicSwPath)) {
        const swSource = fs.readFileSync(publicSwPath, 'utf8');
        const stampedSw = swSource
          .replace(/__VEENEM_VERSION__/g, official.version)
          .replace(/__VEENEM_BUILD_ID__/g, buildId)
          .replace(/__VEENEM_CACHE_TAG__/g, safeCacheTag);
        fs.writeFileSync(distSwPath, stampedSw, 'utf8');
      }

      // 3. Synchroniser dist/manifest.json et dist/manifest.webmanifest
      const srcManifest = path.resolve(process.cwd(), 'public/manifest.webmanifest');
      if (fs.existsSync(srcManifest)) {
        const manifestContent = fs.readFileSync(srcManifest, 'utf8');
        fs.writeFileSync(path.join(distDir, 'manifest.webmanifest'), manifestContent, 'utf8');
        fs.writeFileSync(path.join(distDir, 'manifest.json'), manifestContent, 'utf8');
      }
    },
  };
}

export default defineConfig(({ command }) => {
  const official = loadOfficialVersion();
  const buildId =
    command === 'build'
      ? `${official.displayVersion}-${crypto
          .createHash('sha256')
          .update(`${official.version}:${Date.now()}`)
          .digest('hex')
          .slice(0, 8)}`
      : `${official.displayVersion}-dev`;

  return {
    define: {
      __VEENEM_VERSION__: JSON.stringify(official.version),
      __VEENEM_DISPLAY_VERSION__: JSON.stringify(official.displayVersion),
      __VEENEM_BUILD_ID__: JSON.stringify(buildId),
      __VEENEM_RELEASE_DATE__: JSON.stringify(official.releaseDate),
    },
    plugins: [
      react(),
      tailwindcss(),
      createVeenemReleaseSyncPlugin(official, buildId),
    ],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(process.cwd(), '.'),
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'leaflet',
        'jspdf',
        'qrcode',
        'hls.js',
        'lucide-react',
        'react-markdown',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
      ],
      exclude: ['maplibre-gl'],
    },
    build: {
      chunkSizeWarningLimit: 750,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|scheduler)/,
              },
              {
                name: 'vendor-firebase',
                test: /node_modules[\\/](firebase|@firebase)/,
              },
              {
                name: 'vendor-icons',
                test: /node_modules[\\/]lucide-react/,
              },
              {
                name: 'vendor-markdown',
                test: /node_modules[\\/](react-markdown|remark-|rehype-|unified|mdast-|hast-|micromark)/,
              },
            ],
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio to prevent WebSocket connection failures behind reverse proxy
      hmr: false,
      watch: null,
    },
  };
});
