import React, { useState } from "react";
import {
  Smartphone,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Loader2,
  KeyRound,
  ArrowRight,
  Sparkles,
  ExternalLink,
} from "lucide-react";

export interface PaymentFormProps {
  onSuccess?: (subscriptionData?: any) => void;
  onCancel?: () => void;
  defaultAmount?: number;
}

export default function PaymentForm({
  onSuccess,
  onCancel,
  defaultAmount = 4500,
}: PaymentFormProps) {
  // État des étapes : 'INIT' (sélection et saisie) | 'OTP_REQUIRED' (saisie code OTP) | 'SUCCESS' (déblocage validé)
  const [step, setStep] = useState<"INIT" | "OTP_REQUIRED" | "SUCCESS">("INIT");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [operator, setOperator] = useState("orange"); // 'orange' | 'moov' | 'wave'
  const [otpCode, setOtpCode] = useState("");
  const [transactionId, setTransactionId] = useState<string | null>(null);
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [hasNetworkError, setHasNetworkError] = useState(false);
  const [lastAction, setLastAction] = useState<"INIT" | "OTP">("INIT");
  const [confirmedSubscription, setConfirmedSubscription] = useState<any>(null);

  // 1. Étape d'initiation du paiement (Appel à l'API CinetPay / Backend)
  const handleInitPayment = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    setErrorMessage("");
    setHasNetworkError(false);
    setLastAction("INIT");

    if (!phoneNumber.trim()) {
      setErrorMessage("Veuillez renseigner votre numéro de téléphone payeur.");
      setLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/payment/init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumber: phoneNumber.trim(),
          operator,
          amount: defaultAmount,
        }),
      });

      const data = await response.json().catch(() => {
        throw new Error("fetch failed");
      });

      // Si l'initialisation a réussi ou si une transaction CinetPay a été générée
      if (response.ok && data.success) {
        setTransactionId(data.transactionId || (data.transaction && data.transaction.id));
        if (data.paymentUrl) {
          setPaymentUrl(data.paymentUrl);
        }
        setStep("OTP_REQUIRED"); // On bascule vers l'affichage de la case OTP
      } else if (data.networkError || /fetch failed|injoignable/i.test(data.message || "")) {
        setHasNetworkError(true);
        if (data.transactionId) {
          setTransactionId(data.transactionId);
        }
        setErrorMessage(
          data.message ||
            "Échec de communication avec CinetPay : fetch failed (problème réseau ou hôte injoignable)"
        );
      } else {
        setErrorMessage(data.message || data.error || "Impossible d'initier le paiement.");
      }
    } catch (error: any) {
      console.error("[PaymentForm] Erreur initiation:", error);
      setHasNetworkError(true);
      setErrorMessage(
        "Échec de communication avec CinetPay : fetch failed (problème réseau, hôte injoignable ou blocage CORS)"
      );
    } finally {
      setLoading(false);
    }
  };

  // 2. Étape de validation définitive du code OTP (handleSubmitOTP / confirmPayment)
  const handleValidateOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!otpCode.trim()) {
      setErrorMessage("Veuillez saisir votre code de validation / OTP.");
      return;
    }

    setLoading(true);
    setErrorMessage("");
    setHasNetworkError(false);
    setLastAction("OTP");

    try {
      const response = await fetch("/api/payment/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transactionId,
          otpCode: otpCode.trim(),
        }),
      });

      const data = await response.json().catch(() => {
        throw new Error("fetch failed");
      });

      if (response.ok && data.success) {
        setConfirmedSubscription(data.subscription || data.transaction);
        setStep("SUCCESS"); // Affiche l'écran de succès validé
        if (onSuccess) {
          onSuccess(data.subscription || data.transaction);
        }
      } else if (/fetch failed|injoignable/i.test(data.message || "")) {
        setHasNetworkError(true);
        setErrorMessage(
          "Échec de communication avec CinetPay : fetch failed (problème réseau ou serveur distant injoignable)"
        );
      } else {
        setErrorMessage(data.message || data.error || "Code OTP invalide ou rejeté par l'opérateur.");
      }
    } catch (error: any) {
      console.error("[PaymentForm] Erreur validation OTP:", error);
      setHasNetworkError(true);
      setErrorMessage(
        "Erreur réseau lors de la validation du code OTP (fetch failed). Veuillez vérifier votre connexion et réessayer."
      );
    } finally {
      setLoading(false);
    }
  };

  // 3. Vérification explicite du paiement via le bouton « Vérifier mon paiement »
  const handleVerifyPayment = async () => {
    if (!transactionId || loading) return;
    setLoading(true);
    setErrorMessage("");
    setHasNetworkError(false);

    try {
      const response = await fetch(`/api/payments/verify/${transactionId}`, {
        method: "POST",
      });
      const data = await response.json().catch(() => null);

      if (response.ok && data?.success && data?.status === "SUCCESS") {
        setConfirmedSubscription(data.subscription || data.transaction);
        setStep("SUCCESS");
        if (onSuccess) {
          onSuccess(data.subscription || data.transaction);
        }
      } else {
        setErrorMessage(
          data?.message ||
          "Le paiement n'a pas encore pu être confirmé. Votre compte n'a pas été débité/activé par VEENEM tant que la confirmation n'est pas reçue."
        );
      }
    } catch (err: any) {
      setErrorMessage(
        "Le paiement n'a pas encore pu être confirmé. Votre compte n'a pas été débité/activé par VEENEM tant que la confirmation n'est pas reçue."
      );
    } finally {
      setLoading(false);
    }
  };

  // 4. Action de nouvelle tentative automatique
  const handleRetry = () => {
    if (lastAction === "OTP") {
      handleValidateOtp();
    } else {
      handleInitPayment();
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white dark:bg-stone-900 rounded-2xl shadow-xl p-5 sm:p-6 border border-stone-200 dark:border-stone-800 transition-all text-stone-900 dark:text-stone-100">
      {/* En-tête officiel VEENEM / BMT26 */}
      <div className="flex items-center justify-between pb-4 mb-4 border-b border-stone-100 dark:border-stone-800">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#009E49] flex items-center justify-center text-white font-black text-sm">
            V
          </div>
          <div>
            <h3 className="font-bold text-sm tracking-tight">Pass VEENEM Pro</h3>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              Passerelle Mobile Money UEMOA & Burkina Faso
            </p>
          </div>
        </div>
        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950 text-[#009E49] border border-emerald-200 dark:border-emerald-800">
          {defaultAmount.toLocaleString("fr-FR")} FCFA
        </span>
      </div>

      {/* Affichage des messages d'erreur et bouton Réessayer */}
      {errorMessage && (
        <div className="mb-4 p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 rounded-xl text-xs space-y-2 animate-in fade-in">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span className="leading-snug">{errorMessage}</span>
          </div>

          {/* Bouton Réessayer si erreur réseau fetch failed */}
          {hasNetworkError && (
            <div className="pt-1 flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[10px] text-red-500 italic">Connexion interrompue</span>
              <button
                type="button"
                onClick={handleRetry}
                disabled={loading}
                className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg text-[11px] flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
                <span>Réessayer</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* ÉTAPE 1 : Formulaire d'initiation du paiement */}
      {step === "INIT" && (
        <form onSubmit={handleInitPayment} className="space-y-4">
          <h2 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider flex items-center gap-2">
            <Smartphone className="w-3.5 h-3.5 text-[#009E49]" />
            <span>1. Opérateur de paiement / UEMOA</span>
          </h2>

          {/* Sélecteur d'opérateurs */}
          <div className="space-y-2">
            <label
              className={`flex items-center space-x-3 p-3 border rounded-xl cursor-pointer transition ${
                operator === "orange"
                  ? "border-[#009E49] bg-emerald-50/40 dark:bg-emerald-950/20"
                  : "border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800/50"
              }`}
            >
              <input
                type="radio"
                name="operator"
                value="orange"
                checked={operator === "orange"}
                onChange={(e) => setOperator(e.target.value)}
                className="accent-[#009E49]"
              />
              <div className="flex-1">
                <span className="text-xs font-bold text-stone-800 dark:text-stone-200 block">
                  Orange Money Burkina Faso
                </span>
                <span className="text-[10px] text-stone-500 font-mono">
                  Code USSD : *144*4*4500#
                </span>
              </div>
            </label>

            <label
              className={`flex items-center space-x-3 p-3 border rounded-xl cursor-pointer transition ${
                operator === "moov"
                  ? "border-[#009E49] bg-emerald-50/40 dark:bg-emerald-950/20"
                  : "border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800/50"
              }`}
            >
              <input
                type="radio"
                name="operator"
                value="moov"
                checked={operator === "moov"}
                onChange={(e) => setOperator(e.target.value)}
                className="accent-[#009E49]"
              />
              <div className="flex-1">
                <span className="text-xs font-bold text-stone-800 dark:text-stone-200 block">
                  Moov Africa (Moov Money)
                </span>
                <span className="text-[10px] text-stone-500 font-mono">
                  Validation push ou *555#
                </span>
              </div>
            </label>

            <label
              className={`flex items-center space-x-3 p-3 border rounded-xl cursor-pointer transition ${
                operator === "wave"
                  ? "border-[#009E49] bg-emerald-50/40 dark:bg-emerald-950/20"
                  : "border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800/50"
              }`}
            >
              <input
                type="radio"
                name="operator"
                value="wave"
                checked={operator === "wave"}
                onChange={(e) => setOperator(e.target.value)}
                className="accent-[#009E49]"
              />
              <div className="flex-1">
                <span className="text-xs font-bold text-stone-800 dark:text-stone-200 block">
                  Wave Mobile Money
                </span>
                <span className="text-[10px] text-stone-500">
                  Validation instantanée par QR / SMS
                </span>
              </div>
            </label>
          </div>

          {/* Numéro de téléphone payeur */}
          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
              Numéro de téléphone payeur (Orange / Moov / Wave)
            </label>
            <input
              type="tel"
              placeholder="+226 70 00 00 00"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl focus:ring-2 focus:ring-[#009E49] focus:outline-hidden"
              required
              disabled={loading}
            />
          </div>

          {/* Bouton d'initiation */}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-[#009E49] hover:bg-[#00853e] text-white font-bold rounded-xl transition flex justify-center items-center gap-2 text-xs shadow-md cursor-pointer disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Connexion en cours avec CinetPay...</span>
              </>
            ) : (
              <>
                <span>Initier le paiement ({defaultAmount} FCFA)</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      )}

      {/* ÉTAPE 2 : Saisie dynamique du code OTP */}
      {step === "OTP_REQUIRED" && (
        <form onSubmit={handleValidateOtp} className="space-y-4 animate-in fade-in">
          <div className="p-3.5 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#009E49] flex items-center gap-1.5">
                <KeyRound className="w-4 h-4" />
                Validation mobile requise
              </span>
              {transactionId && (
                <span className="text-[10px] font-mono text-stone-500">
                  Réf: {transactionId.slice(-6)}
                </span>
              )}
            </div>
            {operator === "orange" ? (
              <p className="text-stone-600 dark:text-stone-300 leading-relaxed text-[11px]">
                Composez le <strong className="font-mono text-stone-900 dark:text-white">*144*4*4500#</strong> sur votre mobile Orange pour autoriser la transaction et générer votre code OTP.
              </p>
            ) : (
              <p className="text-stone-600 dark:text-stone-300 leading-relaxed text-[11px]">
                Veuillez renseigner le code d'autorisation temporaire (OTP) reçu par SMS sur le numéro <strong>{phoneNumber}</strong>.
              </p>
            )}
          </div>

          {paymentUrl && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs flex items-center justify-between gap-2 animate-in fade-in">
              <span className="text-[11px] text-stone-700 dark:text-stone-300">
                Portail officiel CinetPay actif :
              </span>
              <a
                href={paymentUrl}
                target="_blank"
                rel="noreferrer"
                className="px-2.5 py-1.5 bg-[#009E49] hover:bg-[#00853e] text-white text-[11px] font-bold rounded-lg flex items-center gap-1.5 shadow-xs transition"
              >
                <span>Ouvrir la page CinetPay</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
              Code de validation / OTP
            </label>
            <input
              type="text"
              inputMode="numeric"
              autoFocus
              placeholder="Ex: 123456"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
              className="w-full px-4 py-3 text-sm font-mono tracking-widest text-center bg-stone-50 dark:bg-stone-800 border-2 border-emerald-500/50 rounded-xl focus:ring-2 focus:ring-[#009E49] focus:outline-hidden"
              required
              disabled={loading}
            />
            <p className="text-[10px] text-stone-500 mt-1 text-center">
              Code à 4 à 8 chiffres généré sur votre mobile.
            </p>
          </div>

          {/* Boutons d'action OTP et Vérifier mon paiement */}
          <div className="space-y-2">
            <button
              type="submit"
              disabled={loading || !otpCode.trim()}
              className="w-full py-3 bg-[#009E49] hover:bg-[#00853e] text-white font-bold rounded-xl transition flex justify-center items-center gap-2 text-xs shadow-md cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Validation du code en cours...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Valider le paiement</span>
                </>
              )}
            </button>

            {transactionId && (
              <button
                type="button"
                onClick={handleVerifyPayment}
                disabled={loading}
                className="w-full py-2.5 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-750 text-stone-800 dark:text-stone-200 font-bold rounded-xl transition border border-stone-300 dark:border-stone-700 flex justify-center items-center gap-2 text-xs cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Vérifier mon paiement</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setStep("INIT");
              setErrorMessage("");
            }}
            disabled={loading}
            className="w-full text-center text-[11px] text-stone-500 hover:text-stone-700 dark:hover:text-stone-300 underline cursor-pointer"
          >
            ← Modifier le numéro ou le moyen de paiement
          </button>
        </form>
      )}

      {/* ÉTAPE 3 : Confirmation du succès et déblocage du service */}
      {step === "SUCCESS" && (
        <div className="text-center py-4 space-y-4 animate-in zoom-in-95">
          <div className="w-14 h-14 bg-emerald-100 dark:bg-emerald-950/60 text-[#009E49] rounded-full mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <div className="space-y-1">
            <h3 className="text-base font-black text-stone-900 dark:text-stone-100">
              Paiement Validé avec Succès !
            </h3>
            <p className="text-xs text-stone-600 dark:text-stone-300">
              Votre formule VEENEM Pro est désormais débloquée et opérationnelle.
            </p>
          </div>

          <div className="p-3 bg-stone-50 dark:bg-stone-800 rounded-xl text-left text-xs space-y-1.5 border border-stone-200 dark:border-stone-700 font-mono">
            <div className="flex justify-between text-[11px]">
              <span className="text-stone-500">Statut :</span>
              <span className="text-[#009E49] font-bold">ACTIF & DÉBLOQUÉ</span>
            </div>
            <div className="flex justify-between text-[11px]">
              <span className="text-stone-500">Montant :</span>
              <span>{defaultAmount} FCFA</span>
            </div>
            {transactionId && (
              <div className="flex justify-between text-[11px]">
                <span className="text-stone-500">Transaction :</span>
                <span className="truncate max-w-[160px]">{transactionId}</span>
              </div>
            )}
          </div>

          <div className="pt-2 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                if (onCancel) onCancel();
                if (onSuccess) onSuccess(confirmedSubscription);
              }}
              className="w-full py-2.5 bg-[#009E49] hover:bg-[#00853e] text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-md cursor-pointer transition"
            >
              <Sparkles className="w-4 h-4" />
              <span>Accéder à VEENEM Pro Illimité</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
