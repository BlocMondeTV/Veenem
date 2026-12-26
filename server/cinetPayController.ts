import type { Request, Response } from 'express';
import dns from 'node:dns';
import {
  CINETPAY_PRODUCTION_ENDPOINTS,
  CINETPAY_SANDBOX_ENDPOINTS,
  isCinetPayMerchantValid,
} from './paymentGateway.ts';
import { getCanonicalAppUrl } from './publicUrl.ts';

// Assurer la résolution DNS IPv4 prioritaire pour éviter les pertes de paquets IPv6 sur Google Cloud Run
try {
  dns.setDefaultResultOrder?.('ipv4first');
} catch {
  // Ignorer si la version Node.js ne supporte pas setDefaultResultOrder
}

// Définition de l'interface complète pour la requête de paiement CinetPay v2
export interface CinetPayPaymentRequest {
  apikey: string;
  site_id: string;
  amount: number;
  currency: string;
  transaction_id: string;
  description: string;
  return_url: string;
  notify_url: string;
  channels: 'ALL' | 'MOBILE_MONEY' | 'CREDIT_CARD' | 'WALLET' | string;
  customer_name: string;
  customer_surname: string;
  customer_email: string;
  customer_phone_number: string;
  customer_address: string;
  customer_city: string;
  customer_country: string;
  customer_state: string;
  customer_zip_code: string;
  metadata?: string;
  invoice_data?: Record<string, any>;
}

// Définition de l'interface de la réponse CinetPay v2
export interface CinetPayApiResponse {
  code: string | number;
  message: string;
  description?: string;
  data?: {
    payment_token?: string;
    payment_url?: string;
    operator_id?: string;
    [key: string]: any;
  };
  api_response_id?: string;
}

/**
 * Contrôleur Express pour initialiser une transaction CinetPay
 * Adapté et durci avec séparation stricte Live / Sandbox.
 */
export async function initCinetPayPayment(req: Request, res: Response) {
  try {
    const apiKey = (process.env.CINETPAY_API_KEY || '').trim();
    const siteId = (process.env.CINETPAY_SITE_ID || '').trim();

    if (!apiKey || !siteId || !isCinetPayMerchantValid(apiKey, siteId)) {
      return res.status(503).json({
        success: false,
        message: "Configuration marchande CinetPay invalide ou manquante : veuillez fournir de vraies clés CINETPAY_API_KEY et CINETPAY_SITE_ID numériques côté serveur.",
        errorCode: "MERCHANT_SETUP_REQUIRED",
      });
    }

    const amount = Number(req.body.amount);
    if (!amount || isNaN(amount) || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Le montant du paiement (amount) est requis et doit être un nombre supérieur à 0."
      });
    }

    const baseUrl = getCanonicalAppUrl().replace(/\/$/, "");
    const isSandbox =
      (process.env.CINETPAY_MODE || "").trim().toLowerCase() === "sandbox" ||
      apiKey.startsWith("sk_test_");
    const targetEndpoint = isSandbox
      ? CINETPAY_SANDBOX_ENDPOINTS.PAYMENT_INIT
      : CINETPAY_PRODUCTION_ENDPOINTS.PAYMENT_INIT;

    const ALLOWED_CURRENCIES = new Set(["XOF", "XAF", "GNF", "CDF", "USD", "EUR"]);
    const requestedCurrency = String(req.body.currency || "XOF").trim().toUpperCase();
    const safeCurrency = ALLOWED_CURRENCIES.has(requestedCurrency) ? requestedCurrency : "XOF";

    const safeSameOriginUrl = (candidate: unknown, fallback: string): string => {
      if (typeof candidate !== "string" || !candidate.trim()) return fallback;
      try {
        const baseOrigin = new URL(baseUrl).origin;
        const parsed = new URL(candidate.trim());
        if ((parsed.protocol === "https:" || parsed.protocol === "http:") && parsed.origin === baseOrigin) {
          return parsed.toString();
        }
      } catch {}
      return fallback;
    };

    const paymentData: CinetPayPaymentRequest = {
      apikey: apiKey,
      site_id: siteId,
      amount: amount,
      currency: safeCurrency,
      transaction_id: req.body.transaction_id || `BMT26-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      description: String(req.body.description || "Abonnement VEENEM Pro").slice(0, 160),
      return_url: safeSameOriginUrl(req.body.return_url, `${baseUrl}/?payment_status=success`),
      notify_url: safeSameOriginUrl(req.body.notify_url, `${baseUrl}/api/payments/cinetpay-notify`),
      channels: req.body.channels || "ALL",
      customer_name: req.body.customer_name || "Client",
      customer_surname: req.body.customer_surname || "BlocMonde",
      customer_email: req.body.customer_email || "contact@blocmondetv26.link",
      customer_phone_number: req.body.customer_phone_number || "",
      customer_address: req.body.customer_address || "Ouagadougou",
      customer_city: req.body.customer_city || "Ouagadougou",
      customer_country: req.body.customer_country || "BF",
      customer_state: req.body.customer_state || "BF",
      customer_zip_code: req.body.customer_zip_code || "00226"
    };

    let lastError: any = null;
    let responseData: any = null;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);
    for (const endpointUrl of [targetEndpoint]) {
      try {
        const response = await fetch(endpointUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'User-Agent': 'VeenemBlocMondeTV26/1.0 (CloudRun Node.js)'
          },
          body: JSON.stringify(paymentData),
          signal: controller.signal
        });

        clearTimeout(timeoutId);

        const result = await response.json().catch(() => null);

        if (!response.ok) {
          throw new Error(`Erreur HTTP distante ${response.status} ${response.statusText} (${JSON.stringify(result || {})})`);
        }

        responseData = result;
        break; // Succès, sortir de la boucle
      } catch (err: any) {
        clearTimeout(timeoutId);
        lastError = err;
        console.warn(`[CinetPay] Échec sur l'endpoint ${endpointUrl}:`, err.message);
        // Si c'est une erreur réseau (DNS, Timeout, Connexion), on tente l'endpoint suivant
      }
    }

    if (responseData) {
      return res.status(200).json({
        success: true,
        data: responseData
      });
    }

    // Si tous les endpoints ont échoué, propager l'erreur analysée
    throw lastError || new Error("Impossible de joindre les serveurs CinetPay.");

  } catch (error: any) {
    console.error("[CinetPay] Erreur technique:", error);

    const errorMessage =
      "Le paiement n'a pas encore pu être confirmé. Votre compte n'a pas été débité/activé par VEENEM tant que la confirmation n'est pas reçue.";

    return res.status(502).json({
      success: false,
      message: errorMessage,
      errorCode: error.name === 'AbortError' ? "TIMEOUT" : "GATEWAY_UNAVAILABLE",
    });
  }
}
