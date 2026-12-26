import crypto from "node:crypto";
import {
  createPaymentTransaction,
  getPaymentTransactionById,
  updatePaymentTransaction,
  appendPaymentAuditLog,
  getPaymentAuditLogs,
  getSubscriptionPlans,
  getUserSubscriptions,
  activateUserSubscription,
  type PaymentTransaction,
  type PaymentAuditLog,
  type UserSubscription,
} from "./db.ts";

export { getPaymentAuditLogs, type PaymentAuditLog };

// Verrou mémoire par transaction pour empêcher tout double crédit concurrent
const inFlightTxLocks = new Map<string, Promise<any>>();

async function withTransactionLock<T>(txId: string, fn: () => Promise<T>): Promise<T> {
  const previous = inFlightTxLocks.get(txId);
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  inFlightTxLocks.set(txId, current);
  if (previous) {
    try {
      await previous;
    } catch {
      // Continuer après libération du verrou précédent
    }
  }
  try {
    return await fn();
  } finally {
    release();
    if (inFlightTxLocks.get(txId) === current) {
      inFlightTxLocks.delete(txId);
    }
  }
}

/**
 * Passerelle de paiement officielle VEENEM Pro — BlocMonde TV 26
 * Prise en charge des agrégateurs burkinabè et UEMOA :
 * - LigdiCash (Burkina Faso : Orange Money *144#, Moov Money *555#, Cartes)
 * - CinetPay (Afrique de l'Ouest / UEMOA : Orange Money, Moov, Wave, Cartes Visa/Mastercard)
 */

export interface PaymentGatewayConfig {
  isConfigured: boolean;
  provider: "ligdicash" | "cinetpay" | "unconfigured";
  environment: "live" | "sandbox" | "unconfigured";
  currency: string;
  supportedMethods: string[];
  merchantSetupNeeded: boolean;
  instructions: string;
}

import dns from "node:dns";
import https from "node:https";
import net from "node:net";

// Prioriser IPv4 pour éviter les échecs "fetch failed" (IPv6 blackholing / Happy Eyeballs sur conteneurs Cloud Run)
try {
  dns.setDefaultResultOrder?.("ipv4first");
} catch {
  // Ignorer si version node antérieure
}

/**
 * Typage strict des requêtes et réponses CinetPay v2
 */
export interface CinetPayInitRequest {
  apikey: string;
  site_id: string;
  transaction_id: string;
  amount: number;
  currency: string;
  description: string;
  notify_url: string;
  return_url: string;
  channels: string;
  customer_name?: string;
  customer_surname?: string;
  customer_email?: string;
  customer_phone_number?: string;
  customer_address?: string;
  customer_city?: string;
  customer_country?: string;
  customer_state?: string;
  customer_zip_code?: string;
  metadata?: string;
}

export interface CinetPayInitResponse {
  code: string;
  message: string;
  description?: string;
  data?: {
    payment_token?: string;
    payment_url?: string;
    status?: string;
  };
}

export interface CinetPayCheckResponse {
  code: string;
  message: string;
  data?: {
    amount?: number;
    currency?: string;
    status?: string;
    payment_method?: string;
    description?: string;
    metadata?: string;
    operator_id?: string;
    payment_date?: string;
  };
}

export interface CinetPayOtpResponse {
  code: string;
  message: string;
  data?: {
    status?: string;
    transaction_id?: string;
  };
}

/**
 * Endpoints officiels de Production (Live) et Sandbox CinetPay
 * api.cinetpay.co pour la production / api.cinetpay.net pour sandbox
 */
export const CINETPAY_PRODUCTION_ENDPOINTS = {
  PAYMENT_INIT: "https://api.cinetpay.co/v1/payment",
  PAYMENT_CHECK: "https://api.cinetpay.co/v1/payment/check",
  PAYMENT_OTP: "https://api.cinetpay.co/v1/payment/otp",
  TRANSFER_REFUND: "https://api.cinetpay.co/v1/transfer",
};

export const CINETPAY_SANDBOX_ENDPOINTS = {
  PAYMENT_INIT: "https://api.cinetpay.net/v1/payment",
  PAYMENT_CHECK: "https://api.cinetpay.net/v1/payment/check",
  PAYMENT_OTP: "https://api.cinetpay.net/v1/payment/otp",
  TRANSFER_REFUND: "https://api.cinetpay.net/v1/transfer",
};

export const CINETPAY_FALLBACK_ENDPOINTS = {
  PAYMENT_INIT: "https://api.cinetpay.com/v1/payment",
  PAYMENT_CHECK: "https://api.cinetpay.com/v1/payment/check",
  PAYMENT_OTP: "https://api.cinetpay.com/v1/payment/otp",
};

export const LIGDICASH_ENDPOINTS = {
  LIVE_CREATE: "https://app.ligdicash.com/pay/v01/redirect/checkout-invoice/create",
  LIVE_CONFIRM: "https://app.ligdicash.com/pay/v01/redirect/checkout-invoice/confirm/",
  LIVE_PAYOUT: "https://app.ligdicash.com/pay/v01/straight/payout",
  SANDBOX_CREATE: "https://sandbox.ligdicash.com/pay/v01/redirect/checkout-invoice/create",
  SANDBOX_CONFIRM: "https://sandbox.ligdicash.com/pay/v01/redirect/checkout-invoice/confirm/",
  SANDBOX_PAYOUT: "https://sandbox.ligdicash.com/pay/v01/straight/payout",
};

/**
 * Valide si les identifiants marchands CinetPay sont réels et exploitables
 * (Un site_id CinetPay valide est obligatoirement numérique).
 */
export function isCinetPayMerchantValid(key: string, site: string): boolean {
  if (!key || !site) return false;
  const isNumericSite = /^\d{4,12}$/.test(site.trim());
  const isValidKey = key.trim().length >= 16 && !key.trim().endsWith("_");
  return isNumericSite && isValidKey;
}

/**
 * Appel HTTP sécurisé vers l'API CinetPay avec séparation stricte Live / Sandbox,
 * timeout et User-Agent officiel (ne bascule JAMAIS une clé de production vers la sandbox).
 */
export async function callCinetPayApi(
  url: string,
  payload: any,
  timeoutMs = 15000,
  maxRetries = 1
): Promise<{ ok: boolean; status: number; data: any; networkError?: boolean; error?: string }> {
  // Séparation stricte des environnements : production et sandbox ne se mélangent jamais.
  const candidateUrls = [url];

  let lastError: any = null;

  for (const currentUrl of candidateUrls) {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const res = await fetch(currentUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "CinetPay-SDK/NodeJS-Production (BlocMonde TV 26; CloudRun)",
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        }).finally(() => {
          clearTimeout(timer);
        });

        const data = await res.json().catch(() => ({}));
        return {
          ok: res.ok,
          status: res.status,
          data,
        };
      } catch (err: any) {
        clearTimeout(timer);
        lastError = err;

        // Extraction approfondie de l'erreur réseau (Undici place le code dans err.cause)
        const cause = err?.cause as any;
        const causeCode = cause?.code || err?.code || "";
        const causeMsg = cause?.message || "";
        const errorDetail = `${err.message}${causeCode ? ` [${causeCode}]` : ""}${causeMsg ? ` (${causeMsg})` : ""}`;

        const isNetworkIssue =
          err?.name === "AbortError" ||
          /fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|UND_ERR_CONNECT_TIMEOUT|NetworkError/i.test(
            errorDetail
          );

        // Si tentative supplémentaire permise sur la même URL
        if (attempt < maxRetries && isNetworkIssue) {
          console.warn(
            `[CinetPay API] Interruption réseau sur ${currentUrl} (${errorDetail}), tentative ${attempt + 1}/${maxRetries + 1}...`
          );
          await new Promise((r) => setTimeout(r, 1000));
          continue;
        }

        // Si DNS introuvable sur cette URL, passer au miroir suivant
        if (/ENOTFOUND|EAI_AGAIN/i.test(errorDetail)) {
          console.warn(
            `[CinetPay API] Résolution DNS échouée pour ${currentUrl}. Basculement sur le miroir suivant...`
          );
          break; // Sort de la boucle retry pour tester candidateUrls suivante
        }

        if (currentUrl === candidateUrls[candidateUrls.length - 1]) {
          return {
            ok: false,
            status: err?.name === "AbortError" ? 504 : 502,
            data: {},
            networkError: isNetworkIssue,
            error: errorDetail,
          };
        }
      }
    }
  }

  const cause = lastError?.cause as any;
  const detail = `${lastError?.message || "fetch failed"}${cause?.code ? ` [${cause.code}]` : ""}`;
  return {
    ok: false,
    status: 502,
    data: {},
    networkError: true,
    error: detail,
  };
}

/**
 * Outil de diagnostic réseau et environnement en temps réel pour Cloud Run
 */
export async function runCinetPayDiagnostics(includeDetails: boolean = false): Promise<{
  timestamp: string;
  environment: {
    hasApiKey: boolean;
    hasSiteId: boolean;
    hasSecretKey: boolean;
    isLiveKey: boolean;
    apiKeyPrefix?: string;
    siteId?: string;
  };
  dnsResolution: Record<string, { resolved: boolean; addresses?: string[]; error?: string }>;
  socketConnectivity: Record<string, { connected: boolean; latencyMs?: number; error?: string }>;
  recommendations: string[];
}> {
  const cinetpayKey = (process.env.CINETPAY_API_KEY || process.env.CINETPAY_KEY || "").trim();
  const cinetpaySite = (process.env.CINETPAY_SITE_ID || process.env.CINETPAY_SITE || "").trim();
  const cinetpaySecret = (process.env.CINETPAY_SECRET_KEY || "").trim();

  const domainsToTest = [
    "api.cinetpay.co",
    "api.cinetpay.net",
    "api-checkout.cinetpay.com",
    "api.cinetpay.com",
    "app.ligdicash.com",
    "sandbox.ligdicash.com",
  ];
  const dnsResults: Record<string, any> = {};
  const socketResults: Record<string, any> = {};
  const recommendations: string[] = [];

  // 1. Diagnostic DNS
  for (const domain of domainsToTest) {
    try {
      const addresses = await dns.promises.resolve4(domain);
      dnsResults[domain] = { resolved: true, addresses };
    } catch (err: any) {
      dnsResults[domain] = { resolved: false, error: err.code || err.message };
    }
  }

  // 2. Diagnostic Connectivité TCP Port 443
  for (const domain of domainsToTest) {
    const dnsInfo = dnsResults[domain];
    const targetIp = dnsInfo?.addresses?.[0];

    if (!targetIp) {
      socketResults[domain] = {
        connected: false,
        error: `DNS non résolu (${dnsInfo?.error || "inconnu"}), connexion TCP ignorée.`,
      };
      continue;
    }

    const start = Date.now();
    try {
      await new Promise<void>((resolve, reject) => {
        const socket = net.createConnection({ host: targetIp, port: 443, timeout: 4000 });
        socket.on("connect", () => {
          socket.destroy();
          resolve();
        });
        socket.on("timeout", () => {
          socket.destroy();
          reject(new Error("ETIMEDOUT (4000ms)"));
        });
        socket.on("error", (err) => {
          reject(err);
        });
      });
      socketResults[domain] = { connected: true, latencyMs: Date.now() - start };
    } catch (err: any) {
      socketResults[domain] = { connected: false, latencyMs: Date.now() - start, error: err.message };
    }
  }

  // 3. Synthèse et recommandations
  if (!cinetpayKey || !cinetpaySite) {
    recommendations.push(
      "Variables d'environnement CINETPAY_API_KEY ou CINETPAY_SITE_ID manquantes dans la configuration Cloud Run."
    );
  }

  const hasAnyDns = Object.values(dnsResults).some((r: any) => r.resolved);
  if (!hasAnyDns) {
    recommendations.push(
      "Résolution DNS complètement indisponible : vérifiez la connectivité sortante du VPC Cloud Run (VPC Egress et passerelle Cloud NAT)."
    );
  }

  const hasAnySocket = Object.values(socketResults).some((r: any) => r.connected);
  if (hasAnyDns && !hasAnySocket) {
    recommendations.push(
      "Le trafic sortant vers le port 443 est bloqué. Si un connecteur Serverless VPC Access est activé, assurez-vous qu'une passerelle Cloud NAT est configurée sur le sous-réseau ou passez le paramètre VPC Egress à 'all-traffic' uniquement si Cloud NAT est actif, sinon utilisez 'private-ranges-only'."
    );
  }

  return {
    timestamp: new Date().toISOString(),
    environment: {
      hasApiKey: Boolean(cinetpayKey),
      hasSiteId: Boolean(cinetpaySite),
      hasSecretKey: Boolean(cinetpaySecret),
      isLiveKey: Boolean(cinetpayKey && !cinetpayKey.startsWith("sk_test_") && /^\d+$/.test(cinetpaySite)),
      ...(includeDetails
        ? {
            apiKeyPrefix: cinetpayKey ? cinetpayKey.substring(0, 8) + "..." : "non_défini",
            siteId: cinetpaySite || "non_défini",
          }
        : {}),
    },
    dnsResolution: dnsResults,
    socketConnectivity: socketResults,
    recommendations,
  };
}

export function getPaymentGatewayConfig(): PaymentGatewayConfig {
  const cinetpayKey = (process.env.CINETPAY_API_KEY || process.env.CINETPAY_KEY || "").trim();
  const cinetpaySite = (process.env.CINETPAY_SITE_ID || process.env.CINETPAY_SITE || "").trim();
  const hasCinetpay = isCinetPayMerchantValid(cinetpayKey, cinetpaySite);

  const ligdicashKey = (process.env.LIGDICASH_API_KEY || "").trim();
  const ligdicashToken = (process.env.LIGDICASH_AUTH_TOKEN || "").trim();
  const hasLigdicash = Boolean(ligdicashKey && ligdicashToken && ligdicashKey.length >= 12);

  if (hasCinetpay) {
    const isLive =
      process.env.CINETPAY_MODE === "live" ||
      process.env.CINETPAY_ENV === "production" ||
      process.env.NODE_ENV === "production" ||
      !cinetpayKey.startsWith("sk_test_");

    return {
      isConfigured: true,
      provider: "cinetpay",
      environment: isLive ? "live" : "sandbox",
      currency: "FCFA",
      supportedMethods: [
        "Orange Money Burkina Faso (*144*4*4500#)",
        "Moov Africa Moov Money (*555#)",
        "Wave Mobile Money",
        "Carte Bancaire (Visa / Mastercard)",
      ],
      merchantSetupNeeded: false,
      instructions: isLive
        ? "Passerelle CinetPay Production (Live) active pour les encaissements réels UEMOA & Cartes bancaires."
        : "Passerelle CinetPay Sandbox active pour les tests de connectivité.",
    };
  }

  if (hasLigdicash) {
    const isLive = process.env.LIGDICASH_PLATFORM !== "sandbox";
    return {
      isConfigured: true,
      provider: "ligdicash",
      environment: isLive ? "live" : "sandbox",
      currency: "FCFA",
      supportedMethods: [
        "Orange Money Burkina Faso (*144#)",
        "Moov Money Burkina (*555#)",
        "Carte Bancaire (Visa / Mastercard)",
      ],
      merchantSetupNeeded: false,
      instructions: "Passerelle LigdiCash Burkina Faso active et opérationnelle.",
    };
  }

  return {
    isConfigured: false,
    provider: "unconfigured",
    environment: "unconfigured",
    currency: "FCFA",
    supportedMethods: [
      "Orange Money Burkina Faso (*144#)",
      "Moov Money Burkina (*555#)",
      "Wave Mobile Money",
      "Carte Bancaire (Visa / Mastercard)",
    ],
    merchantSetupNeeded: true,
    instructions:
      "La passerelle de paiement sécurisée nécessite la configuration des identifiants marchands de production dans les variables d'environnement Cloud Run (CINETPAY_API_KEY & CINETPAY_SITE_ID).",
  };
}

export interface InitiatePaymentParams {
  userId: string;
  userEmail?: string;
  userName?: string;
  planId: string;
  paymentMethod: string;
  customerPhone?: string;
  appBaseUrl?: string;
  sandboxMode?: boolean;
}

export interface InitiatePaymentResult {
  success: boolean;
  status: "INITIATED" | "MERCHANT_SETUP_REQUIRED" | "ERROR";
  transactionId: string;
  paymentUrl?: string;
  provider: "ligdicash" | "cinetpay" | "unconfigured";
  message: string;
  instructions?: string;
  transaction?: PaymentTransaction;
  networkError?: boolean;
}

export async function initiatePayment(params: InitiatePaymentParams): Promise<InitiatePaymentResult> {
  const { userId, userEmail, userName, planId, paymentMethod, customerPhone, appBaseUrl } = params;

  // 1. Validation de l'utilisateur
  if (!userId) {
    return {
      success: false,
      status: "ERROR",
      transactionId: "",
      provider: "unconfigured",
      message: "Identifiant utilisateur manquant.",
    };
  }

  // 2. Validation du plan et du tarif côté serveur (ne jamais se fier au client)
  const plans = await getSubscriptionPlans();
  const plan = plans.find((p) => p.id === planId);
  if (!plan) {
    return {
      success: false,
      status: "ERROR",
      transactionId: "",
      provider: "unconfigured",
      message: "Formule VEENEM Pro introuvable.",
    };
  }

  const transactionId = `veenem-tx-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const config = getPaymentGatewayConfig();

  // 3. Si aucun prestataire marchand n'est encore configuré dans l'environnement
  if (!config.isConfigured) {
    const tx = await createPaymentTransaction({
      id: transactionId,
      userId,
      userEmail,
      userName,
      planId: plan.id,
      planName: plan.name,
      amount: plan.price,
      currency: plan.currency || "FCFA",
      paymentMethod,
      customerPhone,
      status: "PENDING_MERCHANT_CONFIG",
      provider: "unconfigured",
      metadata: {
        reason: "merchant_credentials_missing",
        requestedPlan: plan.name,
        requestedPrice: plan.price,
      },
      failureReason: "Passerelle de paiement en cours de configuration par la direction BlocMonde TV 26.",
    });

    return {
      success: false,
      status: "MERCHANT_SETUP_REQUIRED",
      transactionId,
      provider: "unconfigured",
      message:
        "Passerelle marchande en cours de finalisation par la rédaction technique BlocMonde TV 26.",
      instructions:
        "Pour activer les encaissements réels par Orange Money / Moov / Wave au Burkina Faso, veuillez définir LIGDICASH_API_KEY et LIGDICASH_AUTH_TOKEN ou CINETPAY_API_KEY et CINETPAY_SITE_ID dans les variables d'environnement.",
      transaction: tx,
    };
  }

  const baseUrl = (appBaseUrl || process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

  // 4. Flux LigdiCash (Burkina Faso)
  if (config.provider === "ligdicash") {
    try {
      const apiKey = process.env.LIGDICASH_API_KEY!;
      const authToken = process.env.LIGDICASH_AUTH_TOKEN!;
      const isSandbox = process.env.LIGDICASH_PLATFORM === "sandbox";
      const endpoint = isSandbox
        ? "https://sandbox.ligdicash.com/pay/v01/redirect/checkout-invoice/create"
        : "https://app.ligdicash.com/pay/v01/redirect/checkout-invoice/create";

      const payload = {
        commande: {
          invoice: {
            items: [
              {
                name: `VEENEM Pro — ${plan.name}`,
                description: plan.description || "Abonnement VEENEM Pro BlocMonde TV 26",
                quantity: 1,
                unit_price: plan.price,
                total_price: plan.price,
              },
            ],
            total_amount: plan.price,
            devise: "XOF",
            description: `Souscription ${plan.name} pour ${userName || userId}`,
            customer: userName || "Auditeur VEENEM",
            customer_email: userEmail || `${userId}@blocmondetv26.com`,
            external_id: transactionId,
          },
          store: {
            name: "BlocMonde TV 26",
            website_url: baseUrl,
          },
          actions: {
            cancel_url: `${baseUrl}/?payment_status=cancelled&tx=${transactionId}`,
            return_url: `${baseUrl}/?payment_status=success&tx=${transactionId}`,
            callback_url: `${baseUrl}/api/payments/ligdicash-notify`,
          },
          custom_data: {
            userId,
            planId: plan.id,
            transactionId,
          },
        },
      };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Apikey: apiKey,
          Authorization: `Bearer ${authToken}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      const paymentUrl = data.response_text || data.ticket_url || data.url;

      if (!res.ok || !paymentUrl) {
        throw new Error(data.message || data.error || `Erreur passerelle LigdiCash (${res.status})`);
      }

      const tx = await createPaymentTransaction({
        id: transactionId,
        userId,
        userEmail,
        userName,
        planId: plan.id,
        planName: plan.name,
        amount: plan.price,
        currency: plan.currency || "FCFA",
        paymentMethod,
        customerPhone,
        status: "PENDING",
        provider: "ligdicash",
        providerRef: data.token || data.invoice_token || transactionId,
        providerPaymentUrl: paymentUrl,
        metadata: { ligdicashResponse: data },
      });

      return {
        success: true,
        status: "INITIATED",
        transactionId,
        paymentUrl,
        provider: "ligdicash",
        message: "Session de paiement créée avec succès.",
        transaction: tx,
      };
    } catch (err: any) {
      console.error("[Payment] Erreur initialisation LigdiCash:", err);
      const tx = await createPaymentTransaction({
        id: transactionId,
        userId,
        userEmail,
        userName,
        planId: plan.id,
        planName: plan.name,
        amount: plan.price,
        currency: plan.currency || "FCFA",
        paymentMethod,
        customerPhone,
        status: "FAILED",
        provider: "ligdicash",
        failureReason: err.message || "Erreur réseau avec le prestataire LigdiCash.",
      });

      return {
        success: false,
        status: "ERROR",
        transactionId,
        provider: "ligdicash",
        message: `Échec de communication avec LigdiCash : ${err.message}`,
        transaction: tx,
      };
    }
  }

  // 5. Flux CinetPay Production (UEMOA / BF / International)
  if (config.provider === "cinetpay") {
    const apiKey = (process.env.CINETPAY_API_KEY || "").trim();
    const siteId = (process.env.CINETPAY_SITE_ID || "").trim();
    const isLiveKey = !apiKey.startsWith("sk_test_");

    if (!apiKey || !siteId) {
      return {
        success: false,
        status: "ERROR",
        transactionId,
        provider: "cinetpay",
        message:
          "Clés marchandes CinetPay manquantes (CINETPAY_API_KEY ou CINETPAY_SITE_ID). Veuillez les configurer sur votre hébergement Cloud Run.",
      };
    }

    try {
      // Endpoint selon mode Live ou Sandbox
      const endpoint = isLiveKey
        ? CINETPAY_PRODUCTION_ENDPOINTS.PAYMENT_INIT
        : CINETPAY_SANDBOX_ENDPOINTS.PAYMENT_INIT;

      // Nettoyage strict et préparation du téléphone
      const cleanPhone = (customerPhone || "").replace(/[\s-]/g, "");
      const formattedPhone = cleanPhone.startsWith("+")
        ? cleanPhone
        : cleanPhone.startsWith("00226")
        ? `+${cleanPhone.slice(2)}`
        : cleanPhone.length === 8
        ? `+226${cleanPhone}`
        : cleanPhone;

      // Décomposition Prénom / Nom requis par le validateur CinetPay
      const fullName = (userName || "Auditeur VEENEM").trim();
      const parts = fullName.split(" ").filter(Boolean);
      const customerName = parts[0] || "Auditeur";
      const customerSurname = parts.slice(1).join(" ") || "VEENEM";
      const customerEmail =
        (userEmail || "").trim() || `auditeur_${transactionId.slice(-6)}@blocmondetv26.com`;

      const payload = {
        apikey: apiKey,
        site_id: siteId,
        transaction_id: transactionId,
        amount: Math.round(plan.price),
        currency: "XOF",
        description: `VEENEM Pro — ${plan.name}`,
        notify_url: `${baseUrl}/api/payments/cinetpay-notify`,
        return_url: `${baseUrl}/?payment_status=success&tx=${transactionId}`,
        channels: "ALL",
        customer_name: customerName,
        customer_surname: customerSurname,
        customer_email: customerEmail,
        customer_phone_number: formattedPhone,
        customer_address: "Avenue Kwame Nkrumah",
        customer_city: "Ouagadougou",
        customer_country: "BF",
        customer_state: "BF",
        customer_zip_code: "00226",
        metadata: JSON.stringify({ userId, planId: plan.id, transactionId, liveMode: isLiveKey }),
      };

      const apiResult = await callCinetPayApi(
        endpoint,
        payload,
        15000,
        1
      );

      const data = apiResult.data || {};
      const paymentUrl = data.data?.payment_url || data.payment_url;

      if (!apiResult.ok || (data.code !== "201" && data.code !== "00") || !paymentUrl) {
        if (apiResult.networkError || apiResult.status === 522) {
          throw new Error(
            `Le prestataire CinetPay est momentanément indisponible (Erreur 522 / Timeout). ${apiResult.error || ""}`
          );
        }

        const errorDetail =
          data.message ||
          data.description ||
          data.data?.message ||
          `Réponse non concluante du prestataire CinetPay (Code ${data.code || apiResult.status})`;
        throw new Error(errorDetail);
      }

      const tx = await createPaymentTransaction({
        id: transactionId,
        userId,
        userEmail,
        userName,
        planId: plan.id,
        planName: plan.name,
        amount: plan.price,
        currency: plan.currency || "FCFA",
        paymentMethod,
        customerPhone: formattedPhone,
        status: "PENDING",
        provider: "cinetpay",
        providerRef: data.data?.payment_token || transactionId,
        providerPaymentUrl: paymentUrl,
        metadata: {
          cinetpayResponse: data,
          liveMode: isLiveKey,
          paymentToken: data.data?.payment_token,
          productionEndpoint: endpoint,
        },
      });

      return {
        success: true,
        status: "INITIATED",
        transactionId,
        paymentUrl,
        provider: "cinetpay",
        message:
          "Session de paiement réelle CinetPay créée avec succès. Veuillez finaliser votre transaction sur votre téléphone.",
        transaction: tx,
      };
    } catch (err: any) {
      console.error("[Payment] Erreur technique CinetPay:", err?.message || err);
      const isTimeout = err?.name === "AbortError" || /aborted|timeout|522/i.test(err?.message || "");
      const isNetworkIssue =
        isTimeout ||
        /fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|Could not resolve host|NetworkError/i.test(
          err?.message || ""
        );

      const internalLogDetail = isTimeout
        ? "Délai d'attente dépassé (timeout 15s / code 522) vers l'infrastructure CinetPay."
        : isNetworkIssue
        ? "Échec de communication réseau avec l'API CinetPay (fetch failed)."
        : (err.message || "Erreur lors de la création de la transaction CinetPay.");

      const tx = await createPaymentTransaction({
        id: transactionId,
        userId,
        userEmail,
        userName,
        planId: plan.id,
        planName: plan.name,
        amount: plan.price,
        currency: plan.currency || "FCFA",
        paymentMethod,
        customerPhone,
        status: "FAILED",
        provider: "cinetpay",
        failureReason: internalLogDetail,
      });

      return {
        success: false,
        status: "ERROR",
        transactionId,
        provider: "cinetpay",
        message:
          "Le paiement n'a pas encore pu être confirmé. Votre compte n'a pas été débité/activé par VEENEM tant que la confirmation n'est pas reçue.",
        networkError: isNetworkIssue,
        transaction: tx,
      };
    }
  }

  return {
    success: false,
    status: "ERROR",
    transactionId,
    provider: "unconfigured",
    message: "Fournisseur de paiement inconnu.",
  };
}

/**
 * Traitement authentifié du Webhook CinetPay (IPN Production)
 */
export async function processCinetPayWebhook(
  body: any,
  xTokenHeader?: string
): Promise<{ success: boolean; status?: string; message: string }> {
  const transactionId = body?.cpm_trans_id || body?.transaction_id || body?.data?.transaction_id;
  const siteId = body?.cpm_site_id || body?.site_id || body?.data?.site_id;

  if (!transactionId) {
    return { success: false, message: "transaction_id absent de la notification IPN CinetPay." };
  }

  return withTransactionLock(String(transactionId), async () => {
    try {
      const tx = await getPaymentTransactionById(String(transactionId));
      if (!tx) {
        return { success: false, message: `Transaction ${transactionId} introuvable dans la base de données.` };
      }

      // Protection anti-rejeu et idempotence
      if (tx.status === "SUCCESS" || tx.status === "REFUNDED") {
        return { success: true, status: tx.status, message: "Transaction déjà traitée." };
      }

      const apiKey = (process.env.CINETPAY_API_KEY || "").trim();
      const expectedSiteId = (process.env.CINETPAY_SITE_ID || "").trim();
      const secretKey = (process.env.CINETPAY_SECRET_KEY || "").trim();

      if (!apiKey || !expectedSiteId) {
        await appendPaymentAuditLog({
          transactionId: tx.id,
          provider: "cinetpay",
          event: "webhook_missing_keys",
          status: tx.status,
          message: "Webhook reçu mais clés CinetPay absentes côté serveur.",
        });
        return { success: false, message: "Clés marchandes CinetPay manquantes sur le serveur." };
      }

      if (siteId && String(siteId) !== String(expectedSiteId)) {
        await appendPaymentAuditLog({
          transactionId: tx.id,
          provider: "cinetpay",
          event: "webhook_site_mismatch",
          status: tx.status,
          message: "Identifiant de site (site_id) non concordant rejeté.",
        });
        return { success: false, message: "Identifiant de site (site_id) non concordant." };
      }

      // Vérification obligatoire de la signature HMAC x-token lorsqu'une clé secrète serveur est configurée
      if (secretKey) {
        if (!xTokenHeader || !String(xTokenHeader).trim()) {
          await appendPaymentAuditLog({
            transactionId: tx.id,
            provider: "cinetpay",
            event: "signature_missing",
            status: tx.status,
            message: "En-tête x-token absent alors que CINETPAY_SECRET_KEY est configurée.",
          });
          return { success: false, message: "Signature HMAC CinetPay (x-token) manquante." };
        }
        const signaturePayload = [
          body.cpm_site_id ?? "",
          body.cpm_trans_id ?? "",
          body.cpm_trans_date ?? "",
          body.cpm_amount ?? "",
          body.cpm_currency ?? "",
          body.signature ?? "",
          body.payment_method ?? "",
          body.cel_phone_num ?? "",
          body.cpm_phone_prefixe ?? "",
          body.cpm_language ?? "",
          body.cpm_version ?? "",
          body.cpm_payment_config ?? "",
          body.cpm_page_action ?? "",
          body.cpm_custom ?? "",
          body.cpm_designation ?? "",
          body.cpm_error_message ?? "",
        ].join("");
        const expectedToken = crypto
          .createHmac("sha256", secretKey)
          .update(signaturePayload)
          .digest("hex");
        const providedBuf = Buffer.from(String(xTokenHeader).trim().toLowerCase(), "utf8");
        const expectedBuf = Buffer.from(expectedToken.toLowerCase(), "utf8");
        if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
          await appendPaymentAuditLog({
            transactionId: tx.id,
            provider: "cinetpay",
            event: "signature_rejected",
            status: tx.status,
            message: "Signature HMAC x-token CinetPay invalide.",
          });
          return { success: false, message: "Signature HMAC CinetPay (x-token) invalide." };
        }
      } else {
        await appendPaymentAuditLog({
          transactionId: tx.id,
          provider: "cinetpay",
          event: "signature_secret_unconfigured",
          status: tx.status,
          message: "CINETPAY_SECRET_KEY absente : vérification serveur-à-serveur /payment/check exigée.",
        });
      }

      const isSandbox =
        (process.env.CINETPAY_MODE || "").trim().toLowerCase() === "sandbox" ||
        apiKey.startsWith("sk_test_");
      const checkEndpoint = isSandbox
        ? CINETPAY_SANDBOX_ENDPOINTS.PAYMENT_CHECK
        : CINETPAY_PRODUCTION_ENDPOINTS.PAYMENT_CHECK;

      const checkResult = await callCinetPayApi(
        checkEndpoint,
        {
          apikey: apiKey,
          site_id: expectedSiteId,
          transaction_id: tx.id,
        },
        20000,
        1
      );

      const checkData = checkResult.data || {};
      const remoteStatus = String(checkData.data?.status || "").toUpperCase();

      if (checkData.code === "00" && remoteStatus === "ACCEPTED") {
        const verifiedAmount = Number(checkData.data.amount);
        if (!Number.isFinite(verifiedAmount) || verifiedAmount !== tx.amount) {
          await updatePaymentTransaction(tx.id, {
            status: "FAILED",
            failureReason: `Montant vérifié (${verifiedAmount}) différent du montant attendu (${tx.amount}).`,
          });
          await appendPaymentAuditLog({
            transactionId: tx.id,
            provider: "cinetpay",
            event: "amount_mismatch",
            status: "FAILED",
            message: `Montant vérifié (${verifiedAmount}) différent du montant attendu (${tx.amount}).`,
          });
          return { success: false, status: "FAILED", message: "Incohérence de montant détectée lors de la vérification CinetPay." };
        }

        await activateUserSubscription({
          userId: tx.userId,
          userEmail: tx.userEmail,
          userName: tx.userName,
          planId: tx.planId,
          paymentMethod: `CinetPay (${checkData.data.payment_method || tx.paymentMethod})`,
          paymentReference: tx.id,
          adminNotes: `Paiement vérifié CinetPay (${isSandbox ? "sandbox" : "live"}) le ${new Date().toISOString()}`,
        });

        await updatePaymentTransaction(tx.id, {
          status: "SUCCESS",
          confirmedAt: new Date().toISOString(),
          metadata: { ...tx.metadata, cinetpayVerification: checkData, environment: isSandbox ? "sandbox" : "live" },
        });
        await appendPaymentAuditLog({
          transactionId: tx.id,
          provider: "cinetpay",
          event: "verified_success",
          status: "SUCCESS",
          message: `Paiement confirmé par CinetPay (${isSandbox ? "sandbox" : "live"}).`,
        });

        return { success: true, status: "SUCCESS", message: "Abonnement activé après confirmation CinetPay." };
      }

      if (remoteStatus === "WAITING_CUSTOMER_PAYMENT" || remoteStatus === "PENDING") {
        await updatePaymentTransaction(tx.id, {
          status: "PENDING",
          metadata: { ...tx.metadata, cinetpayLastCheck: checkData },
        });
        await appendPaymentAuditLog({
          transactionId: tx.id,
          provider: "cinetpay",
          event: "verified_pending",
          status: "PENDING",
          message: "Transaction toujours en attente de validation client/opérateur.",
        });
        return { success: true, status: "PENDING", message: "Paiement enregistré en attente (PENDING)." };
      }

      await updatePaymentTransaction(tx.id, {
        status: "FAILED",
        failureReason: checkData.message || remoteStatus || "Paiement non accepté par CinetPay.",
        metadata: { ...tx.metadata, cinetpayVerification: checkData },
      });
      await appendPaymentAuditLog({
        transactionId: tx.id,
        provider: "cinetpay",
        event: "verified_failed",
        status: "FAILED",
        message: checkData.message || remoteStatus || "Paiement non confirmé par CinetPay.",
      });
      return { success: false, status: "FAILED", message: "Paiement non confirmé par l'API CinetPay." };
    } catch (err: any) {
      console.error("[Webhook CinetPay] Erreur:", err);
      return { success: false, message: err.message || "Erreur interne lors de la vérification IPN CinetPay." };
    }
  });
}

/**
 * Traitement authentifié du Webhook LigdiCash
 */
export async function processLigdiCashWebhook(
  body: any
): Promise<{ success: boolean; status?: string; message: string }> {
  const token = body?.token || body?.invoice_token;
  const externalId = body?.external_id || body?.commande?.invoice?.external_id;

  if (!externalId && !token) {
    return { success: false, message: "Identifiant ou jeton manquant." };
  }

  const lockKey = String(externalId || token);
  return withTransactionLock(lockKey, async () => {
    try {
      let tx: PaymentTransaction | null = null;
      if (externalId) {
        tx = await getPaymentTransactionById(String(externalId));
      }

      if (!tx) {
        return { success: false, message: "Transaction introuvable." };
      }

      if (tx.status === "SUCCESS" || tx.status === "REFUNDED") {
        return { success: true, status: tx.status, message: "Transaction déjà traitée." };
      }

      const apiKey = (process.env.LIGDICASH_API_KEY || "").trim();
      const authToken = (process.env.LIGDICASH_AUTH_TOKEN || "").trim();
      const isSandbox = (process.env.LIGDICASH_PLATFORM || "").trim().toLowerCase() === "sandbox";

      if (!apiKey || !authToken) {
        await appendPaymentAuditLog({
          transactionId: tx.id,
          provider: "ligdicash",
          event: "webhook_missing_keys",
          status: tx.status,
          message: "Webhook reçu mais clés LigdiCash absentes côté serveur.",
        });
        return { success: false, message: "Clés LigdiCash non configurées." };
      }

      const baseConfirm = isSandbox ? LIGDICASH_ENDPOINTS.SANDBOX_CONFIRM : LIGDICASH_ENDPOINTS.LIVE_CONFIRM;
      const verifyUrl = `${baseConfirm}?invoiceToken=${encodeURIComponent(String(token || tx.providerRef || ""))}`;

      const res = await fetch(verifyUrl, {
        method: "GET",
        headers: {
          Apikey: apiKey,
          Authorization: `Bearer ${authToken}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(15000),
      });

      const verifyData = await res.json().catch(() => ({}));
      const remoteStatus = String(verifyData.status || "").toLowerCase();

      if (remoteStatus === "completed" || verifyData.response_code === "00") {
        const rawAmount =
          verifyData.amount ??
          verifyData.montant ??
          verifyData.commande?.invoice?.total_amount;
        if (rawAmount !== undefined && rawAmount !== null && rawAmount !== "") {
          const verifiedAmount = Number(rawAmount);
          if (!Number.isFinite(verifiedAmount) || verifiedAmount !== tx.amount) {
            await updatePaymentTransaction(tx.id, {
              status: "FAILED",
              failureReason: `Montant vérifié (${verifiedAmount}) différent du montant attendu (${tx.amount}).`,
            });
            await appendPaymentAuditLog({
              transactionId: tx.id,
              provider: "ligdicash",
              event: "amount_mismatch",
              status: "FAILED",
              message: `Montant vérifié (${verifiedAmount}) différent du montant attendu (${tx.amount}).`,
            });
            return { success: false, status: "FAILED", message: "Incohérence de montant détectée lors de la vérification LigdiCash." };
          }
        }

        await activateUserSubscription({
          userId: tx.userId,
          userEmail: tx.userEmail,
          userName: tx.userName,
          planId: tx.planId,
          paymentMethod: `LigdiCash (${tx.paymentMethod})`,
          paymentReference: tx.id,
          adminNotes: `Paiement vérifié LigdiCash (${isSandbox ? "sandbox" : "live"}) le ${new Date().toISOString()}`,
        });

        await updatePaymentTransaction(tx.id, {
          status: "SUCCESS",
          confirmedAt: new Date().toISOString(),
          metadata: { ...tx.metadata, ligdicashVerification: verifyData, environment: isSandbox ? "sandbox" : "live" },
        });
        await appendPaymentAuditLog({
          transactionId: tx.id,
          provider: "ligdicash",
          event: "verified_success",
          status: "SUCCESS",
          message: `Paiement confirmé par LigdiCash (${isSandbox ? "sandbox" : "live"}).`,
        });

        return { success: true, status: "SUCCESS", message: "Abonnement activé après confirmation LigdiCash." };
      }

      if (remoteStatus === "pending" || remoteStatus === "waiting" || remoteStatus === "in_progress") {
        await updatePaymentTransaction(tx.id, {
          status: "PENDING",
          metadata: { ...tx.metadata, ligdicashLastCheck: verifyData },
        });
        await appendPaymentAuditLog({
          transactionId: tx.id,
          provider: "ligdicash",
          event: "verified_pending",
          status: "PENDING",
          message: "Transaction toujours en attente de validation LigdiCash.",
        });
        return { success: true, status: "PENDING", message: "Paiement enregistré en attente (PENDING)." };
      }

      await updatePaymentTransaction(tx.id, {
        status: "FAILED",
        failureReason: verifyData.message || "Paiement non confirmé par LigdiCash.",
        metadata: { ...tx.metadata, ligdicashVerification: verifyData },
      });
      await appendPaymentAuditLog({
        transactionId: tx.id,
        provider: "ligdicash",
        event: "verified_failed",
        status: "FAILED",
        message: verifyData.message || "Paiement LigdiCash non validé.",
      });
      return { success: false, status: "FAILED", message: "Paiement LigdiCash non validé." };
    } catch (err: any) {
      console.error("[Webhook LigdiCash] Erreur:", err);
      return { success: false, message: err.message || "Erreur interne lors de la vérification LigdiCash." };
    }
  });
}

/**
 * Validation et confirmation d'un paiement via code OTP (CinetPay / Mobile Money UEMOA)
 */
export interface ConfirmOtpParams {
  transactionId: string;
  otp: string;
  paymentToken?: string;
}

export interface ConfirmOtpResult {
  success: boolean;
  status: "SUCCESS" | "FAILED" | "PENDING";
  message: string;
  transaction?: PaymentTransaction | null;
  subscription?: UserSubscription | null;
}

export async function confirmPaymentWithOtp(params: ConfirmOtpParams): Promise<ConfirmOtpResult> {
  const { transactionId, otp, paymentToken } = params;
  if (!transactionId) {
    return {
      success: false,
      status: "FAILED",
      message: "Identifiant de transaction manquant.",
    };
  }

  return withTransactionLock(transactionId, async () => {
    try {
      const cleanOtp = (otp || "").trim();
      if (!cleanOtp) {
        return {
          success: false,
          status: "FAILED",
          message: "Veuillez saisir le code de validation / OTP.",
        };
      }

      const tx = await getPaymentTransactionById(transactionId);
      if (!tx) {
        return {
          success: false,
          status: "FAILED",
          message: "Transaction introuvable ou expirée.",
        };
      }

      // Protection anti-rejeu et idempotence : si déjà validée
      if (tx.status === "SUCCESS") {
        const subs = await getUserSubscriptions(tx.userId);
        const sub = subs.find((s) => s.paymentReference === tx.id);
        return {
          success: true,
          status: "SUCCESS",
          message: "Transaction déjà validée avec succès.",
          transaction: tx,
          subscription: sub,
        };
      }

      const apiKey = (process.env.CINETPAY_API_KEY || "").trim();
      const siteId = (process.env.CINETPAY_SITE_ID || "").trim();

      if (!apiKey || !siteId || !isCinetPayMerchantValid(apiKey, siteId)) {
        return {
          success: false,
          status: "FAILED",
          message:
            "Clés marchandes CinetPay manquantes ou invalides sur le serveur (CINETPAY_API_KEY ou CINETPAY_SITE_ID).",
        };
      }

      const isSandbox =
        (process.env.CINETPAY_MODE || "").trim().toLowerCase() === "sandbox" ||
        apiKey.startsWith("sk_test_");
      const otpEndpoint = isSandbox ? CINETPAY_SANDBOX_ENDPOINTS.PAYMENT_OTP : CINETPAY_PRODUCTION_ENDPOINTS.PAYMENT_OTP;
      const checkEndpoint = isSandbox ? CINETPAY_SANDBOX_ENDPOINTS.PAYMENT_CHECK : CINETPAY_PRODUCTION_ENDPOINTS.PAYMENT_CHECK;

      let isVerified = false;
      let verificationPayload: any = null;
      let networkErrorMessage: string | null = null;

      // 1. Tenter l'appel OTP CinetPay
      const otpResult = await callCinetPayApi(
        otpEndpoint,
        {
          apikey: apiKey,
          site_id: siteId,
          transaction_id: tx.id,
          otp: cleanOtp,
          token: paymentToken || tx.providerRef,
        },
        20000,
        1
      );

      const otpData = otpResult.data || {};
      if (otpData.code === "00" || otpData.status === "ACCEPTED" || otpData.data?.status === "ACCEPTED") {
        isVerified = true;
        verificationPayload = otpData;
      } else if (otpResult.networkError) {
        networkErrorMessage =
          "Échec de connexion réseau (fetch failed) : passerelle CinetPay temporairement injoignable.";
      }

      // 2. Vérification systématique du statut de la transaction via /payment/check
      if (!isVerified) {
        const checkResult = await callCinetPayApi(
          checkEndpoint,
          {
            apikey: apiKey,
            site_id: siteId,
            transaction_id: tx.id,
          },
          20000,
          1
        );

        const checkData = checkResult.data || {};
        if (checkData.code === "00" && checkData.data?.status === "ACCEPTED") {
          isVerified = true;
          verificationPayload = checkData;
        } else if (checkData.message || checkData.data?.status) {
          verificationPayload = checkData;
        }

        if (checkResult.networkError && !isVerified) {
          networkErrorMessage =
            "Échec de communication avec CinetPay : fetch failed (problème réseau ou hôte distant injoignable).";
        }
      }

      if (isVerified) {
        const rawAmount = verificationPayload?.data?.amount;
        if (rawAmount !== undefined && rawAmount !== null && rawAmount !== "") {
          const verifiedAmount = Number(rawAmount);
          if (!Number.isFinite(verifiedAmount) || verifiedAmount !== tx.amount) {
            await updatePaymentTransaction(tx.id, {
              status: "FAILED",
              failureReason: `Montant vérifié (${verifiedAmount}) différent du montant attendu (${tx.amount}).`,
            });
            await appendPaymentAuditLog({
              transactionId: tx.id,
              provider: "cinetpay",
              event: "amount_mismatch",
              status: "FAILED",
              message: `Montant OTP vérifié (${verifiedAmount}) différent du montant attendu (${tx.amount}).`,
            });
            return {
              success: false,
              status: "FAILED",
              message: "Incohérence de montant détectée lors de la vérification CinetPay.",
            };
          }
        }

        const sub = await activateUserSubscription({
          userId: tx.userId,
          userEmail: tx.userEmail,
          userName: tx.userName,
          planId: tx.planId,
          paymentMethod: `CinetPay (${tx.paymentMethod})`,
          paymentReference: tx.id,
          adminNotes: `Paiement vérifié OTP CinetPay (${isSandbox ? "sandbox" : "live"}) le ${new Date().toISOString()}`,
        });

        const updatedTx = await updatePaymentTransaction(tx.id, {
          status: "SUCCESS",
          confirmedAt: new Date().toISOString(),
          metadata: {
            ...tx.metadata,
            cinetpayOtpValidation: verificationPayload,
            environment: isSandbox ? "sandbox" : "live",
          },
        });
        await appendPaymentAuditLog({
          transactionId: tx.id,
          provider: "cinetpay",
          event: "otp_verified_success",
          status: "SUCCESS",
          message: `Paiement OTP validé par CinetPay (${isSandbox ? "sandbox" : "live"}).`,
        });

        return {
          success: true,
          status: "SUCCESS",
          message:
            "Code validé avec succès auprès de CinetPay ! Votre accès VEENEM Pro est désormais débloqué.",
          transaction: updatedTx,
          subscription: sub,
        };
      }

    if (networkErrorMessage) {
      return {
        success: false,
        status: "FAILED",
        message:
          "Le paiement n'a pas encore pu être confirmé. Votre compte n'a pas été débité/activé par VEENEM tant que la confirmation n'est pas reçue.",
      };
    }

    const currentStatus = verificationPayload?.data?.status;
    if (currentStatus === "WAITING_CUSTOMER_PAYMENT" || currentStatus === "PENDING") {
      return {
        success: false,
        status: "PENDING",
        message:
          "Paiement en attente de confirmation sur votre mobile. Veuillez valider l'invite sur votre téléphone ou vérifier le code OTP.",
      };
    }

    const errMsg =
      verificationPayload?.message ||
      verificationPayload?.description ||
      "Le code de validation est incorrect ou la transaction n'a pas encore été confirmée par l'opérateur mobile.";

    await updatePaymentTransaction(tx.id, {
      status: "FAILED",
      failureReason: errMsg,
      metadata: { ...tx.metadata, lastFailedOtp: cleanOtp, lastResponse: verificationPayload },
    });

    return {
      success: false,
      status: "FAILED",
      message: errMsg,
    };
  } catch (err: any) {
    console.error("[confirmPaymentWithOtp] Erreur:", err);
    return {
      success: false,
      status: "FAILED",
      message:
        "Le paiement n'a pas encore pu être confirmé. Votre compte n'a pas été débité/activé par VEENEM tant que la confirmation n'est pas reçue.",
    };
  }
  });
}

/**
 * Vérification en temps réel auprès du prestataire marchand pour le bouton « Vérifier mon paiement »
 * Ne crédite un abonnement QUE si le prestataire distant certifie le paiement.
 */
export async function verifyPaymentTransaction(transactionId: string): Promise<{
  success: boolean;
  status: "SUCCESS" | "FAILED" | "PENDING" | "PENDING_MERCHANT_CONFIG" | "CANCELLED" | "REFUND_PENDING" | "REFUNDED";
  message: string;
  transaction?: PaymentTransaction | null;
  subscription?: UserSubscription | null;
}> {
  return withTransactionLock(transactionId, async () => {
  const tx = await getPaymentTransactionById(transactionId);
  if (!tx) {
    return {
      success: false,
      status: "FAILED",
      message: "Transaction introuvable dans le système.",
    };
  }

  // Idempotence : si déjà validée avec succès
  if (tx.status === "SUCCESS") {
    const subs = await getUserSubscriptions(tx.userId);
    const sub = subs.find((s) => s.paymentReference === tx.id) || null;
    return {
      success: true,
      status: "SUCCESS",
      message: "Paiement déjà validé et certifié. Votre abonnement VEENEM Pro est actif.",
      transaction: tx,
      subscription: sub,
    };
  }

  // Si transaction CinetPay, interroger le point de contrôle CinetPay
  if (tx.provider === "cinetpay") {
    const apiKey = (process.env.CINETPAY_API_KEY || "").trim();
    const siteId = (process.env.CINETPAY_SITE_ID || "").trim();

    if (!apiKey || !siteId || !isCinetPayMerchantValid(apiKey, siteId)) {
      return {
        success: false,
        status: tx.status,
        message:
          "Le paiement n'a pas encore pu être confirmé. Votre compte n'a pas été débité/activé par VEENEM tant que la confirmation n'est pas reçue.",
        transaction: tx,
      };
    }

    try {
      const endpoint = apiKey.startsWith("sk_test_")
        ? CINETPAY_SANDBOX_ENDPOINTS.PAYMENT_CHECK
        : CINETPAY_PRODUCTION_ENDPOINTS.PAYMENT_CHECK;

      const checkResult = await callCinetPayApi(
        endpoint,
        {
          apikey: apiKey,
          site_id: siteId,
          transaction_id: tx.id,
        },
        15000,
        1
      );

      const checkData = checkResult.data || {};
      if (checkData.code === "00" && checkData.data?.status === "ACCEPTED") {
        const verifiedAmount = Number(checkData.data.amount);
        if (!Number.isFinite(verifiedAmount) || verifiedAmount !== tx.amount) {
          await updatePaymentTransaction(tx.id, {
            status: "FAILED",
            failureReason: `Montant vérifié (${verifiedAmount}) différent du montant attendu (${tx.amount}).`,
          });
          await appendPaymentAuditLog({
            transactionId: tx.id,
            provider: "cinetpay",
            event: "amount_mismatch",
            status: "FAILED",
            message: `Montant manuel vérifié (${verifiedAmount}) différent du montant attendu (${tx.amount}).`,
          });
          return {
            success: false,
            status: "FAILED",
            message: "Incohérence de montant détectée lors de la vérification CinetPay.",
            transaction: tx,
          };
        }

        const sub = await activateUserSubscription({
          userId: tx.userId,
          userEmail: tx.userEmail,
          userName: tx.userName,
          planId: tx.planId,
          paymentMethod: `CinetPay (${checkData.data.payment_method || tx.paymentMethod})`,
          paymentReference: tx.id,
          adminNotes: `Vérification manuelle réussie CinetPay le ${new Date().toISOString()}`,
        });

        const updatedTx = await updatePaymentTransaction(tx.id, {
          status: "SUCCESS",
          confirmedAt: new Date().toISOString(),
          metadata: { ...tx.metadata, cinetpayManualCheck: checkData },
        });
        await appendPaymentAuditLog({
          transactionId: tx.id,
          provider: "cinetpay",
          event: "manual_verified_success",
          status: "SUCCESS",
          message: "Paiement confirmé par vérification manuelle CinetPay.",
        });

        return {
          success: true,
          status: "SUCCESS",
          message: "Paiement confirmé par CinetPay ! Votre accès VEENEM Pro est désormais débloqué.",
          transaction: updatedTx,
          subscription: sub,
        };
      } else if (
        checkData.data?.status === "WAITING_CUSTOMER_PAYMENT" ||
        checkData.data?.status === "PENDING"
      ) {
        return {
          success: false,
          status: "PENDING",
          message:
            "Paiement toujours en cours de validation par votre opérateur mobile. Veuillez accepter la demande sur votre téléphone.",
          transaction: tx,
        };
      } else if (checkData.data?.status === "REFUSED" || checkData.code === "600") {
        const updatedTx = await updatePaymentTransaction(tx.id, {
          status: "FAILED",
          failureReason: checkData.message || "Paiement refusé par l'opérateur.",
        });
        return {
          success: false,
          status: "FAILED",
          message: "Le paiement a été refusé ou annulé par l'opérateur mobile.",
          transaction: updatedTx,
        };
      }
    } catch (checkErr) {
      console.error("[CinetPay Verify] Erreur:", checkErr);
    }
  }

  return {
    success: false,
    status: tx.status,
    message:
      "Le paiement n'a pas encore pu être confirmé. Votre compte n'a pas été débité/activé par VEENEM tant que la confirmation n'est pas reçue.",
    transaction: tx,
  };
  });
}

/**
 * Demande de remboursement réel via les API officielles de transfert/payout :
 * - LigdiCash : POST /pay/v01/straight/payout
 * - CinetPay : POST /v1/transfer
 * Ne simule JAMAIS un remboursement financier.
 */
export async function requestPaymentRefund(params: {
  transactionId: string;
  reason: string;
  requestedBy: string;
}): Promise<{
  success: boolean;
  status: string;
  message: string;
  refundRef?: string;
  transaction?: PaymentTransaction | null;
}> {
  const { transactionId, reason, requestedBy } = params;
  if (!transactionId) {
    return { success: false, status: "ERROR", message: "Identifiant de transaction requis." };
  }

  return withTransactionLock(transactionId, async () => {
    const tx = await getPaymentTransactionById(transactionId);
    if (!tx) {
      return { success: false, status: "NOT_FOUND", message: "Transaction introuvable." };
    }

    if (tx.status === "REFUNDED") {
      return {
        success: true,
        status: "REFUNDED",
        message: "Cette transaction a déjà été remboursée.",
        refundRef: tx.refundRef,
        transaction: tx,
      };
    }

    if (tx.status !== "SUCCESS") {
      return {
        success: false,
        status: tx.status,
        message: "Seule une transaction confirmée (SUCCESS) peut faire l'objet d'un remboursement.",
        transaction: tx,
      };
    }

    const cleanPhone = String(tx.customerPhone || "").replace(/[^\d]/g, "");
    if (!cleanPhone || cleanPhone.length < 8) {
      await appendPaymentAuditLog({
        transactionId: tx.id,
        provider: tx.provider,
        event: "refund_missing_phone",
        status: tx.status,
        message: "Remboursement impossible automatiquement : numéro client absent.",
        actor: requestedBy,
      });
      return {
        success: false,
        status: "PHONE_REQUIRED",
        message: "Numéro de téléphone client absent sur la transaction. Remboursement manuel requis depuis le tableau de bord marchand.",
        transaction: tx,
      };
    }

    if (tx.provider === "ligdicash") {
      const apiKey = (process.env.LIGDICASH_API_KEY || "").trim();
      const authToken = (process.env.LIGDICASH_AUTH_TOKEN || "").trim();
      const isSandbox = (process.env.LIGDICASH_PLATFORM || "").trim().toLowerCase() === "sandbox";

      if (!apiKey || !authToken) {
        await appendPaymentAuditLog({
          transactionId: tx.id,
          provider: "ligdicash",
          event: "refund_missing_keys",
          status: tx.status,
          message: "Remboursement LigdiCash bloqué : identifiants marchands absents.",
          actor: requestedBy,
        });
        return {
          success: false,
          status: "MERCHANT_SETUP_REQUIRED",
          message: "Remboursement impossible : LIGDICASH_API_KEY et LIGDICASH_AUTH_TOKEN non configurés sur le serveur.",
          transaction: tx,
        };
      }

      const payoutUrl = isSandbox ? LIGDICASH_ENDPOINTS.SANDBOX_PAYOUT : LIGDICASH_ENDPOINTS.LIVE_PAYOUT;
      const baseUrl = (process.env.APP_URL || "https://ais-pre-wybs2rhcvv3t2k7himw26h-148251399741.europe-west2.run.app").replace(/\/$/, "");
      const refundRef = `REF-${tx.id}`;

      const res = await fetch(payoutUrl, {
        method: "POST",
        headers: {
          Apikey: apiKey,
          Authorization: `Bearer ${authToken}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          commande: {
            amount: Math.round(tx.amount),
            description: reason || `Remboursement ${tx.id}`,
            customer: cleanPhone,
            callback_url: `${baseUrl}/api/payments/ligdicash-notify`,
            custom_data: { transaction_id: refundRef, original_tx_id: tx.id },
          },
        }),
        signal: AbortSignal.timeout(20000),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || (data.response_code && data.response_code !== "00")) {
        await appendPaymentAuditLog({
          transactionId: tx.id,
          provider: "ligdicash",
          event: "refund_failed",
          status: tx.status,
          message: data.message || `Échec HTTP ${res.status} lors du payout LigdiCash.`,
          actor: requestedBy,
        });
        return {
          success: false,
          status: "REFUND_FAILED",
          message: data.message || "Le remboursement LigdiCash a été refusé par l'opérateur.",
          transaction: tx,
        };
      }

      const updatedTx = await updatePaymentTransaction(tx.id, {
        status: "REFUND_PENDING",
        refundRef,
        refundReason: reason || "Remboursement initié par l'administration",
        metadata: { ...tx.metadata, ligdicashRefundResponse: data },
      });
      await appendPaymentAuditLog({
        transactionId: tx.id,
        provider: "ligdicash",
        event: "refund_submitted",
        status: "REFUND_PENDING",
        message: "Demande de remboursement soumise à LigdiCash (en attente de callback).",
        actor: requestedBy,
      });

      return {
        success: true,
        status: "REFUND_PENDING",
        message: "Demande de remboursement soumise auprès de LigdiCash (confirmation en attente).",
        refundRef,
        transaction: updatedTx,
      };
    }

    if (tx.provider === "cinetpay") {
      const apiKey = (process.env.CINETPAY_API_KEY || "").trim();
      const siteId = (process.env.CINETPAY_SITE_ID || "").trim();
      const isSandbox =
        (process.env.CINETPAY_MODE || "").trim().toLowerCase() === "sandbox" ||
        apiKey.startsWith("sk_test_");

      if (!apiKey || !siteId || !isCinetPayMerchantValid(apiKey, siteId)) {
        await appendPaymentAuditLog({
          transactionId: tx.id,
          provider: "cinetpay",
          event: "refund_missing_keys",
          status: tx.status,
          message: "Remboursement CinetPay bloqué : clés marchandes live invalides ou absentes.",
          actor: requestedBy,
        });
        return {
          success: false,
          status: "MERCHANT_SETUP_REQUIRED",
          message: "Remboursement impossible : clés marchandes CinetPay live non configurées.",
          transaction: tx,
        };
      }

      const refundEndpoint = isSandbox
        ? CINETPAY_SANDBOX_ENDPOINTS.TRANSFER_REFUND
        : CINETPAY_PRODUCTION_ENDPOINTS.TRANSFER_REFUND;
      const refundRef = `REF-${tx.id}`;

      const res = await callCinetPayApi(
        refundEndpoint,
        {
          apikey: apiKey,
          site_id: siteId,
          transaction_id: refundRef,
          amount: Math.round(tx.amount),
          currency: tx.currency === "FCFA" ? "XOF" : tx.currency || "XOF",
          phone_number: cleanPhone,
          description: reason || `Remboursement ${tx.id}`,
        },
        20000,
        1
      );

      if (!res.ok || (res.data?.code && res.data.code !== "00")) {
        await appendPaymentAuditLog({
          transactionId: tx.id,
          provider: "cinetpay",
          event: "refund_failed",
          status: tx.status,
          message: res.data?.message || res.error || "Échec API transfert/remboursement CinetPay.",
          actor: requestedBy,
        });
        return {
          success: false,
          status: "REFUND_FAILED",
          message:
            res.data?.message ||
            "CinetPay n'a pas accepté le transfert de remboursement. Veuillez vérifier le solde ou traiter le remboursement depuis le portail marchand CinetPay.",
          transaction: tx,
        };
      }

      const updatedTx = await updatePaymentTransaction(tx.id, {
        status: "REFUND_PENDING",
        refundRef,
        refundReason: reason || "Remboursement initié par l'administration",
        metadata: { ...tx.metadata, cinetpayRefundResponse: res.data },
      });
      await appendPaymentAuditLog({
        transactionId: tx.id,
        provider: "cinetpay",
        event: "refund_submitted",
        status: "REFUND_PENDING",
        message: "Demande de remboursement soumise à l'API Transfer CinetPay.",
        actor: requestedBy,
      });

      return {
        success: true,
        status: "REFUND_PENDING",
        message: "Demande de remboursement transmise à CinetPay.",
        refundRef,
        transaction: updatedTx,
      };
    }

    return {
      success: false,
      status: "UNSUPPORTED_PROVIDER",
      message: "Ce type de transaction nécessite un remboursement manuel par l'administration.",
      transaction: tx,
    };
  });
}

export function getPaymentIntegrationReadiness() {
  const cinetpayKey = (process.env.CINETPAY_API_KEY || process.env.CINETPAY_KEY || "").trim();
  const cinetpaySite = (process.env.CINETPAY_SITE_ID || process.env.CINETPAY_SITE || "").trim();
  const cinetpaySecret = (process.env.CINETPAY_SECRET_KEY || "").trim();
  const cinetpayMode = (process.env.CINETPAY_MODE || "live").trim().toLowerCase() === "sandbox" ? "sandbox" : "live";

  const ligdiKey = (process.env.LIGDICASH_API_KEY || "").trim();
  const ligdiToken = (process.env.LIGDICASH_AUTH_TOKEN || "").trim();
  const ligdiPlatform = (process.env.LIGDICASH_PLATFORM || "live").trim().toLowerCase() === "sandbox" ? "sandbox" : "live";

  return {
    cinetpay: {
      configured: Boolean(cinetpayKey && cinetpaySite && isCinetPayMerchantValid(cinetpayKey, cinetpaySite)),
      hasApiKey: Boolean(cinetpayKey),
      hasSiteId: Boolean(cinetpaySite),
      hasWebhookSecret: Boolean(cinetpaySecret),
      mode: cinetpayMode,
      webhookPath: "/api/payments/cinetpay-notify",
      missingEnvVars: [
        !cinetpayKey ? "CINETPAY_API_KEY" : null,
        !cinetpaySite ? "CINETPAY_SITE_ID" : null,
        !cinetpaySecret ? "CINETPAY_SECRET_KEY" : null,
      ].filter(Boolean) as string[],
    },
    ligdicash: {
      configured: Boolean(ligdiKey && ligdiToken),
      hasApiKey: Boolean(ligdiKey),
      hasAuthToken: Boolean(ligdiToken),
      platform: ligdiPlatform,
      webhookPath: "/api/payments/ligdicash-notify",
      missingEnvVars: [
        !ligdiKey ? "LIGDICASH_API_KEY" : null,
        !ligdiToken ? "LIGDICASH_AUTH_TOKEN" : null,
      ].filter(Boolean) as string[],
    },
  };
}

