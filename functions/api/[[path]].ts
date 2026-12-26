/**
 * Cloudflare Pages Function : Proxy inverse transparent pour toutes les requêtes /api/*
 *
 * Avantages :
 * - Préserve 100 % des appels fetch("/api/...") existants dans VEENEM sans modifier les composants.
 * - Garde le navigateur en même origine HTTPS (aucun problème CORS, aucune clé secrète côté client).
 * - Transmet intégralement GET/POST/PUT/PATCH/DELETE, SSE (streaming IA), Range (audio/podcasts) et jetons Bearer.
 *
 * Variable d'environnement à définir dans Cloudflare Pages → Settings → Environment variables :
 *   BACKEND_ORIGIN = https://votre-backend-veenem.onrender.com (sans slash final)
 */

interface Env {
  BACKEND_ORIGIN?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
}

const FORWARD_REQUEST_HEADERS = [
  "accept",
  "accept-language",
  "authorization",
  "content-type",
  "range",
  "if-none-match",
  "if-modified-since",
  "x-admin-token",
  "x-admin-pin",
  "x-requested-with",
  "x-user-id",
  "x-token",
  "cache-control",
];

function jsonResponse(payload: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export const onRequest = async (context: PagesContext): Promise<Response> => {
  const { request, env } = context;

  const rawOrigin = (env.BACKEND_ORIGIN || "").trim().replace(/\/+$/, "");
  if (!rawOrigin || !/^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?$/i.test(rawOrigin)) {
    return jsonResponse(
      {
        success: false,
        error:
          "Service backend VEENEM non configuré. Veuillez définir la variable BACKEND_ORIGIN dans Cloudflare Pages.",
      },
      503
    );
  }

  const incomingUrl = new URL(request.url);
  const targetUrl = new URL(`${incomingUrl.pathname}${incomingUrl.search}`, `${rawOrigin}/`);

  // Répondre directement aux pré-requêtes CORS en même origine
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  const headers = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const val = request.headers.get(name);
    if (val) headers.set(name, val);
  }

  // Transmettre l'IP cliente réelle et l'origine publique pour le rate-limiting et les URLs de retour
  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp) headers.set("x-forwarded-for", cfIp);
  headers.set("x-forwarded-proto", incomingUrl.protocol.replace(":", ""));
  headers.set("x-forwarded-host", incomingUrl.host);
  headers.set("origin", incomingUrl.origin);

  const method = request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";

  try {
    const upstreamResponse = await fetch(targetUrl.toString(), {
      method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: "manual",
    });

    const responseHeaders = new Headers(upstreamResponse.headers);
    responseHeaders.delete("content-encoding");
    responseHeaders.delete("content-length");
    responseHeaders.set("X-Content-Type-Options", "nosniff");

    // Préserver la non-mise en cache pour les réponses API dynamiques et flux SSE
    const ct = (responseHeaders.get("content-type") || "").toLowerCase();
    if (ct.includes("text/event-stream") || ct.includes("application/json")) {
      if (!responseHeaders.has("cache-control")) {
        responseHeaders.set("Cache-Control", "no-store");
      }
    }

    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    });
  } catch {
    return jsonResponse(
      {
        success: false,
        error:
          "Le serveur backend VEENEM est temporairement inaccessible ou en cours de réveil (offre gratuite). Veuillez réessayer dans quelques secondes.",
      },
      502
    );
  }
};
