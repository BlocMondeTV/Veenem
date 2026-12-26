import React, { useState, useEffect } from "react";
import {
  X,
  Check,
  ShieldCheck,
  Clock,
  Smartphone,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Loader2,
  Info,
  RefreshCw,
  KeyRound,
} from "lucide-react";
import { SubscriptionPlan, UserSubscription, UserUsageState, PaymentTransaction } from "../types";
import { useAuth } from "../firebase/AuthContext";
import PaymentForm from "./PaymentForm";

interface SubscriptionModalProps {
  isOpen: boolean;
  onClose: () => void;
  usageState?: UserUsageState | null;
  onSubscriptionActivated?: () => void;
}

interface PaymentConfig {
  isConfigured: boolean;
  provider: "ligdicash" | "cinetpay" | "unconfigured";
  environment: "live" | "sandbox" | "unconfigured";
  currency: string;
  supportedMethods: string[];
  merchantSetupNeeded: boolean;
  instructions: string;
}

export const SubscriptionModal: React.FC<SubscriptionModalProps> = ({
  isOpen,
  onClose,
  usageState,
  onSubscriptionActivated,
}) => {
  const { user, profile } = useAuth();
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string>("Orange Money Burkina Faso (*144*4*6*montant#)");
  const [paymentPhone, setPaymentPhone] = useState<string>("");
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);

  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [activationSuccess, setActivationSuccess] = useState<UserSubscription | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [countdownText, setCountdownText] = useState<string>("");

  // État de la transaction en cours
  const [activeTx, setActiveTx] = useState<PaymentTransaction | null>(null);
  const [merchantNotice, setMerchantNotice] = useState<string | null>(null);
  const [paymentRedirectUrl, setPaymentRedirectUrl] = useState<string | null>(null);
  const [isPollingStatus, setIsPollingStatus] = useState<boolean>(false);

  // État de la saisie dynamique OTP / Code de validation (CinetPay & Mobile Money)
  const [showOtpInput, setShowOtpInput] = useState<boolean>(false);
  const [otpCode, setOtpCode] = useState<string>("");
  const [isSubmittingOtp, setIsSubmittingOtp] = useState<boolean>(false);
  const [isVerifyingPayment, setIsVerifyingPayment] = useState<boolean>(false);
  const [hasNetworkError, setHasNetworkError] = useState<boolean>(false);
  const [lastAction, setLastAction] = useState<"checkout" | "otp" | "verify" | null>(null);
  const [viewMode, setViewMode] = useState<"standard" | "express">("standard");

  useEffect(() => {
    if (isOpen) {
      // 1. Charger les formules disponibles
      fetch("/api/subscriptions/plans")
        .then((res) => res.json())
        .then((data) => {
          if (data.success && Array.isArray(data.plans)) {
            setPlans(data.plans);
            const popular = data.plans.find((p: SubscriptionPlan) => p.isPopular) || data.plans[0];
            setSelectedPlan(popular);
            if (popular?.paymentMethods?.length > 0) {
              setSelectedPaymentMethod(popular.paymentMethods[0]);
            }
          }
        })
        .catch((err) => console.warn("Failed to load plans:", err));

      // 2. Charger l'état de la passerelle de paiement
      fetch("/api/payments/config")
        .then((res) => res.json())
        .then((data) => {
          if (data.success && data.config) {
            setPaymentConfig(data.config);
          }
        })
        .catch((err) => console.warn("Failed to load payment config:", err));
    }
  }, [isOpen]);

  useEffect(() => {
    if (!usageState?.cycleRemainingMs) return;

    const updateCountdown = () => {
      const now = Date.now();
      const diff = Math.max(0, usageState.cycleResetAt - now);
      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);
      setCountdownText(
        `${String(hours).padStart(2, "0")} h ${String(minutes).padStart(2, "0")} min ${String(seconds).padStart(2, "0")} s`
      );
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [usageState]);

  // Polling de vérification si une transaction est initiée
  useEffect(() => {
    if (!activeTx || activeTx.status !== "PENDING" || !isPollingStatus) return;

    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/payments/status/${activeTx.id}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data.success && data.transaction) {
          if (data.transaction.status === "SUCCESS") {
            setIsPollingStatus(false);
            setActivationSuccess(data.subscription || {
              id: data.transaction.id,
              userId: data.transaction.userId,
              planId: data.transaction.planId,
              planName: data.transaction.planName,
              amount: data.transaction.amount,
              currency: data.transaction.currency,
              paymentMethod: data.transaction.paymentMethod,
              status: "ACTIVE",
              activatedAt: Date.now(),
              expiresAt: Date.now() + 24 * 3600 * 1000,
              createdAt: new Date().toISOString(),
            });
            setShowOtpInput(false);
            if (onSubscriptionActivated) {
              onSubscriptionActivated();
            }
          } else if (data.transaction.status === "FAILED") {
            setIsPollingStatus(false);
            setErrorMessage(data.transaction.failureReason || "La transaction a été refusée par l'opérateur.");
          }
        }
      } catch (e) {
        console.warn("Polling payment status notice:", e);
      }
    }, 3500);

    return () => clearInterval(timer);
  }, [activeTx, isPollingStatus, onSubscriptionActivated]);

  if (!isOpen) return null;

  // 1. Initialisation de la demande de paiement
  const handleCheckout = async (e?: React.FormEvent, forceSandbox = false) => {
    if (e) e.preventDefault();
    setErrorMessage(null);
    setMerchantNotice(null);
    setPaymentRedirectUrl(null);
    setHasNetworkError(false);
    setLastAction("checkout");

    if (!selectedPlan) {
      setErrorMessage("Veuillez sélectionner une formule.");
      return;
    }

    if (!paymentPhone.trim()) {
      setErrorMessage("Veuillez renseigner votre numéro de téléphone (Orange Money, Moov Money ou Wave).");
      return;
    }

    setIsProcessing(true);
    try {
      const userId = user?.uid || (usageState?.userId ? usageState.userId : `guest_${Date.now()}`);
      const userEmail = user?.email || undefined;
      const userName = (profile as any)?.name || profile?.displayName || user?.displayName || `Auditeur ${paymentPhone.trim()}`;

      // Appel sécurisé au serveur pour créer la session de paiement
      const res = await fetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          userEmail,
          userName,
          planId: selectedPlan.id,
          paymentMethod: selectedPaymentMethod,
          customerPhone: paymentPhone.trim(),
          sandboxMode: forceSandbox,
        }),
      });

      const data = await res.json().catch(() => {
        throw new Error("Réponse serveur invalide.");
      });

      if (data.status === "MERCHANT_SETUP_REQUIRED") {
        setActiveTx(data.transaction);
        setShowOtpInput(true); // Ouvre la case de validation OTP pour saisie ou test
        setMerchantNotice(
          data.instructions ||
          "La passerelle de paiement requiert l'activation des clés d'API marchandes (CINETPAY_API_KEY ou LIGDICASH_API_KEY) par la direction technique BlocMonde TV 26."
        );
        return;
      }

      if (!res.ok || !data.success) {
        if (data.networkError || /fetch failed|injoignable/i.test(data.message || "")) {
          setHasNetworkError(true);
          if (data.transaction) {
            setActiveTx(data.transaction);
          }
          throw new Error(data.message || "Échec de connexion réseau (fetch failed) : Hôte CinetPay injoignable.");
        }
        throw new Error(data.message || data.error || "Impossible d'initialiser le paiement.");
      }

      if (data.status === "INITIATED") {
        setActiveTx(data.transaction);
        setShowOtpInput(true); // Affiche la saisie dynamique OTP
        if (data.paymentUrl) {
          setPaymentRedirectUrl(data.paymentUrl);
          setIsPollingStatus(true);
        }
      }
    } catch (err: any) {
      const isFetchFailed =
        err?.name === "TypeError" ||
        /fetch failed|Failed to fetch|NetworkError|net::ERR|network|injoignable/i.test(err?.message || "");
      if (isFetchFailed) {
        setHasNetworkError(true);
        setErrorMessage(
          err.message ||
          "Échec de connexion réseau (fetch failed) : Impossible de contacter la passerelle CinetPay. Problème réseau ou hôte injoignable."
        );
      } else {
        setErrorMessage(err.message || "Erreur lors de l'initialisation du paiement.");
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // 2. Soumission et validation du code OTP
  const handleSubmitOTP = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeTx) {
      setErrorMessage("Aucune session de paiement active.");
      return;
    }
    if (!otpCode.trim()) {
      setErrorMessage("Veuillez saisir votre code de validation / OTP.");
      return;
    }

    setErrorMessage(null);
    setHasNetworkError(false);
    setLastAction("otp");
    setIsSubmittingOtp(true);

    try {
      const res = await fetch("/api/payments/confirm-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transactionId: activeTx.id,
          otp: otpCode.trim(),
          paymentToken: activeTx.providerRef,
        }),
      });

      const data = await res.json().catch(() => {
        throw new Error("Réponse serveur invalide lors de la validation du code OTP.");
      });

      if (!res.ok || !data.success) {
        throw new Error(data.message || data.error || "Échec de validation du code OTP.");
      }

      // Succès authentifié : activation immédiate et déblocage du service
      setIsPollingStatus(false);
      const validatedSub: UserSubscription = data.subscription || {
        id: data.transaction?.id || activeTx.id,
        userId: activeTx.userId,
        planId: activeTx.planId,
        planName: activeTx.planName,
        amount: activeTx.amount,
        currency: activeTx.currency,
        paymentMethod: activeTx.paymentMethod,
        status: "ACTIVE",
        activatedAt: Date.now(),
        expiresAt: Date.now() + 24 * 3600 * 1000,
        createdAt: new Date().toISOString(),
      };

      setActivationSuccess(validatedSub);
      setShowOtpInput(false);

      if (onSubscriptionActivated) {
        onSubscriptionActivated();
      }
    } catch (err: any) {
      const isFetchFailed =
        err?.name === "TypeError" ||
        /fetch failed|Failed to fetch|NetworkError|net::ERR|network|injoignable/i.test(err?.message || "");
      if (isFetchFailed) {
        setHasNetworkError(true);
        setErrorMessage(
          "Échec de connexion réseau (fetch failed) : Le serveur ou la passerelle CinetPay est momentanément injoignable. Veuillez réessayer."
        );
      } else {
        setErrorMessage(err.message || "Erreur lors de la validation du code OTP.");
      }
    } finally {
      setIsSubmittingOtp(false);
    }
  };

  // 3. Vérification explicite du paiement via le bouton « Vérifier mon paiement »
  const handleVerifyPayment = async () => {
    if (!activeTx || isVerifyingPayment) return;
    setIsVerifyingPayment(true);
    setErrorMessage(null);
    setHasNetworkError(false);
    setLastAction("verify");

    try {
      const res = await fetch(`/api/payments/verify/${activeTx.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json().catch(() => null);

      if (res.ok && data?.success && data?.status === "SUCCESS") {
        setIsPollingStatus(false);
        const sub: UserSubscription = data.subscription || {
          id: data.transaction?.id || activeTx.id,
          userId: activeTx.userId,
          planId: activeTx.planId,
          planName: activeTx.planName,
          amount: activeTx.amount,
          currency: activeTx.currency,
          paymentMethod: activeTx.paymentMethod,
          status: "ACTIVE",
          activatedAt: Date.now(),
          expiresAt: Date.now() + 24 * 3600 * 1000,
          createdAt: new Date().toISOString(),
        };
        setActivationSuccess(sub);
        setShowOtpInput(false);
        if (onSubscriptionActivated) {
          onSubscriptionActivated();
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
      setIsVerifyingPayment(false);
    }
  };

  // 4. Nouvelle tentative en cas d'erreur réseau
  const handleRetry = () => {
    if (lastAction === "otp") {
      handleSubmitOTP();
    } else if (lastAction === "verify") {
      handleVerifyPayment();
    } else {
      handleCheckout();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-xs animate-in fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="subscription-modal-title"
    >
      <div className="relative w-full max-w-2xl bg-white dark:bg-stone-900 rounded-3xl shadow-2xl border border-stone-200 dark:border-stone-800 overflow-hidden text-stone-900 dark:text-stone-100 flex flex-col max-h-[92vh]">
        {/* Top Flag Stripe */}
        <div className="h-1.5 w-full flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        {/* Modal Header */}
        <div className="p-4 sm:p-6 pb-3 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/logo-bmt26.png"
              alt="Logo Officiel VEENEM BlocMonde TV 26"
              className="w-10 h-10 rounded-xl object-contain bg-stone-950 p-1 border border-stone-800 flex-shrink-0"
              width="40"
              height="40"
            />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 id="subscription-modal-title" className="text-base sm:text-lg font-black tracking-tight uppercase">
                  Accès VEENEM Illimité
                </h2>
                <span className="text-[10px] bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold px-2 py-0.5 rounded-full border border-amber-500/20">
                  OFFRE OFFICIELLE
                </span>
                {paymentConfig?.isConfigured ? (
                  <span className="text-[10px] bg-[#009E49]/10 text-[#009E49] font-bold px-2 py-0.5 rounded-full border border-[#009E49]/20 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    PAIEMENT SÉCURISÉ 🇧🇫
                  </span>
                ) : (
                  <span className="text-[10px] bg-stone-500/10 text-stone-600 dark:text-stone-400 font-bold px-2 py-0.5 rounded-full border border-stone-500/20">
                    PASSERELLE OFFICIELLE
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                BlocMonde TV 26 — Soutien à l'information souveraine
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 transition cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {/* Cycle Remaining Info Banner */}
          {usageState && !usageState.isUnlimited && (
            <div className="bg-stone-50 dark:bg-stone-800/60 p-3.5 rounded-2xl border border-stone-200 dark:border-stone-700/60 flex items-center justify-between flex-wrap gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#009E49] flex-shrink-0" />
                <span>
                  Quota gratuit : <strong>{usageState.remainingQuestions}/20 questions</strong> • Écoute radio : <strong>{Math.floor(usageState.remainingRadioSeconds / 60)} min restantes</strong>
                </span>
              </div>
              <div className="text-[11px] font-mono font-bold text-stone-600 dark:text-stone-300 bg-white dark:bg-stone-900 px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700">
                Renouvellement dans : {countdownText || "Calcul en cours..."}
              </div>
            </div>
          )}

          {/* Activation Success Message */}
          {activationSuccess ? (
            <div className="bg-[#009E49]/10 border border-[#009E49]/30 rounded-2xl p-5 text-center space-y-2 animate-in zoom-in-95">
              <CheckCircle2 className="w-12 h-12 text-[#009E49] mx-auto" />
              <h3 className="text-base font-bold text-[#009E49]">
                Accès Illimité Confirmé et Activé !
              </h3>
              <p className="text-xs text-stone-600 dark:text-stone-300">
                Formule : <strong>{activationSuccess.planName}</strong>
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono">
                Paiement validé par la passerelle officielle. Valable jusqu'au {new Date(activationSuccess.expiresAt).toLocaleString("fr-FR")}
              </p>
              <p className="text-xs text-stone-600 dark:text-stone-300 pt-1">
                Vos questions et votre écoute radio sont désormais débloquées sans aucune coupure.
              </p>
              <button
                onClick={onClose}
                className="mt-3 px-5 py-2 bg-[#009E49] text-white text-xs font-bold rounded-xl cursor-pointer hover:bg-[#00853e] transition"
              >
                Reprendre ma conversation
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Sélecteur de mode : Choix des formules vs Paiement Express CinetPay Live */}
              <div className="flex items-center gap-1.5 p-1 bg-stone-100 dark:bg-stone-850 rounded-xl max-w-sm mx-auto text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setViewMode("standard")}
                  className={`flex-1 py-1.5 px-3 rounded-lg transition text-center cursor-pointer ${
                    viewMode === "standard"
                      ? "bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-xs"
                      : "text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
                  }`}
                >
                  Toutes les formules
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("express")}
                  className={`flex-1 py-1.5 px-3 rounded-lg transition text-center cursor-pointer ${
                    viewMode === "express"
                      ? "bg-[#009E49] text-white shadow-xs"
                      : "text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
                  }`}
                >
                  ⚡ Express CinetPay
                </button>
              </div>

              {viewMode === "express" ? (
                <div className="pt-2 animate-in fade-in">
                  <PaymentForm
                    defaultAmount={selectedPlan?.price || 4500}
                    onSuccess={(sub) => {
                      setActivationSuccess(
                        sub || {
                          id: `sub_${Date.now()}`,
                          userId: user?.uid || "user",
                          planId: selectedPlan?.id || "plan-7d",
                          planName: selectedPlan?.name || "Pass VEENEM Pro",
                          amount: selectedPlan?.price || 4500,
                          currency: "FCFA",
                          paymentMethod: "CinetPay Mobile Money",
                          status: "ACTIVE",
                          activatedAt: Date.now(),
                          expiresAt: Date.now() + 7 * 24 * 3600 * 1000,
                          createdAt: new Date().toISOString(),
                        }
                      );
                      if (onSubscriptionActivated) {
                        onSubscriptionActivated();
                      }
                    }}
                    onCancel={() => setViewMode("standard")}
                  />
                </div>
              ) : (
                <>
                  {/* Formules Plans Cards */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 dark:text-stone-300 uppercase tracking-wider block mb-2.5">
                      1. Choisissez votre formule d'accès
                    </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {plans.map((plan) => {
                    const isSelected = selectedPlan?.id === plan.id;
                    return (
                      <div
                        key={plan.id}
                        onClick={() => {
                          setSelectedPlan(plan);
                          if (plan.paymentMethods && plan.paymentMethods.length > 0) {
                            setSelectedPaymentMethod(plan.paymentMethods[0]);
                          }
                        }}
                        className={`relative rounded-2xl p-4 border transition-all cursor-pointer flex flex-col justify-between ${
                          isSelected
                            ? "border-[#009E49] bg-[#009E49]/5 dark:bg-[#009E49]/10 shadow-md ring-2 ring-[#009E49]/20"
                            : "border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/60 hover:border-stone-300 dark:hover:border-stone-700"
                        }`}
                      >
                        {plan.isPopular && (
                          <span className="absolute -top-2.5 right-3 bg-[#EF2B2D] text-white text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider shadow-xs">
                            Recommandé
                          </span>
                        )}
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <h4 className="text-xs font-bold uppercase tracking-tight">{plan.name}</h4>
                            {isSelected && <Check className="w-4 h-4 text-[#009E49]" />}
                          </div>
                          <div className="text-lg font-black text-stone-900 dark:text-stone-100 my-1">
                            {plan.price.toLocaleString("fr-FR")}{" "}
                            <span className="text-xs font-semibold text-stone-500">{plan.currency}</span>
                          </div>
                          <p className="text-[11px] text-stone-500 dark:text-stone-400 line-clamp-2 mb-2">
                            {plan.description}
                          </p>
                        </div>
                        <ul className="text-[10px] space-y-1 text-stone-600 dark:text-stone-400 border-t border-stone-100 dark:border-stone-800/60 pt-2">
                          {plan.features.slice(0, 3).map((feat, idx) => (
                            <li key={idx} className="flex items-start gap-1">
                              <span className="text-[#009E49] font-bold">✓</span>
                              <span className="line-clamp-1">{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Payment Details Form */}
              {selectedPlan && (
                <form onSubmit={handleCheckout} className="space-y-4 pt-1">
                  <div>
                    <label className="text-xs font-bold text-stone-700 dark:text-stone-300 uppercase tracking-wider block mb-1.5">
                      2. Opérateur de paiement burkinabè / UEMOA
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(selectedPlan.paymentMethods && selectedPlan.paymentMethods.length > 0
                        ? selectedPlan.paymentMethods
                        : ["Orange Money Burkina Faso (*144#)", "Moov Money Burkina (*555#)", "Wave Mobile Money", "Carte Bancaire"]
                      ).map((method, idx) => (
                        <label
                          key={idx}
                          className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs cursor-pointer transition ${
                            selectedPaymentMethod === method
                              ? "border-[#009E49] bg-[#009E49]/5 dark:bg-[#009E49]/10 font-bold"
                              : "border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-850"
                          }`}
                        >
                          <input
                            type="radio"
                            name="paymentMethod"
                            checked={selectedPaymentMethod === method}
                            onChange={() => setSelectedPaymentMethod(method)}
                            className="text-[#009E49] focus:ring-[#009E49]"
                          />
                          <Smartphone className="w-4 h-4 text-[#009E49] flex-shrink-0" />
                          <span className="text-[11px] leading-tight">{method}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {!showOtpInput ? (
                    <div>
                      <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                        Numéro de téléphone payeur (Orange / Moov / Wave)
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: +226 70 00 00 00 ou 07 00 00 00"
                        value={paymentPhone}
                        onChange={(e) => setPaymentPhone(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-[#009E49]"
                        required
                        disabled={isProcessing}
                      />
                    </div>
                  ) : (
                    /* Zone dynamique de saisie du Code de validation / OTP */
                    activeTx && (
                      <div className="bg-emerald-500/5 dark:bg-emerald-950/25 border-2 border-emerald-500/30 rounded-2xl p-4 sm:p-5 space-y-3.5 animate-in fade-in slide-in-from-bottom-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-[#009E49] font-bold text-xs uppercase tracking-wider">
                            <KeyRound className="w-4 h-4" />
                            <span>Code de validation / OTP</span>
                          </div>
                          <span className="text-[10px] bg-stone-200 dark:bg-stone-800 px-2 py-0.5 rounded-full font-mono text-stone-600 dark:text-stone-300">
                            Réf: {activeTx.id.slice(-8)}
                          </span>
                        </div>

                        {/* Instructions adaptées à l'opérateur */}
                        <div className="text-[11px] text-stone-600 dark:text-stone-300 bg-white/90 dark:bg-stone-900/90 p-3 rounded-xl border border-stone-200/80 dark:border-stone-800 space-y-1">
                          <p className="font-semibold text-stone-800 dark:text-stone-200">
                            Validation mobile requise ({selectedPaymentMethod}) :
                          </p>
                          {selectedPaymentMethod.toLowerCase().includes("orange") ? (
                            <p className="leading-relaxed">
                              Composez le <strong className="text-[#009E49] font-mono">*144*4*6*{activeTx.amount}#</strong> sur votre mobile Orange pour générer votre code d'autorisation OTP, ou saisissez le code reçu par SMS.
                            </p>
                          ) : selectedPaymentMethod.toLowerCase().includes("moov") ? (
                            <p className="leading-relaxed">
                              Validez l'invite sur votre mobile Moov (<strong className="text-[#009E49] font-mono">*555#</strong>) ou renseignez le code de confirmation SMS reçu.
                            </p>
                          ) : (
                            <p className="leading-relaxed">
                              Entrez le code de confirmation à usage unique (OTP) envoyé par SMS sur votre numéro <strong>{paymentPhone}</strong>.
                            </p>
                          )}
                        </div>

                        {/* Champ de saisie OTP */}
                        <div>
                          <label className="text-xs font-bold text-stone-800 dark:text-stone-200 block mb-1">
                            Code de validation / OTP
                          </label>
                          <div className="relative">
                            <input
                              type="text"
                              inputMode="numeric"
                              autoFocus
                              value={otpCode}
                              onChange={(e) => setOtpCode(e.target.value)}
                              placeholder="Entrez votre code OTP (ex: 123456)"
                              className="w-full px-3.5 py-2.5 text-sm font-mono tracking-widest bg-white dark:bg-stone-900 border-2 border-emerald-500/40 rounded-xl focus:border-[#009E49] focus:ring-2 focus:ring-[#009E49]/20 outline-hidden transition"
                              disabled={isSubmittingOtp}
                            />
                            {otpCode && (
                              <span className="absolute right-3 top-3 text-[10px] text-stone-400 font-mono">
                                {otpCode.length} car.
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-stone-500 dark:text-stone-400 mt-1">
                            Montant de l'opération : <strong>{activeTx.amount} {activeTx.currency}</strong> ({activeTx.planName})
                          </p>
                        </div>

                        {/* Bouton de confirmation OTP & Bouton Vérifier mon paiement */}
                        <div className="pt-1 flex items-center justify-between gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              setShowOtpInput(false);
                              setActiveTx(null);
                              setErrorMessage(null);
                            }}
                            className="text-[11px] text-stone-500 hover:text-stone-700 dark:hover:text-stone-300 underline cursor-pointer"
                            disabled={isSubmittingOtp || isVerifyingPayment}
                          >
                            Modifier le numéro ou l'offre
                          </button>

                          <div className="flex items-center gap-2 ml-auto">
                            <button
                              type="button"
                              onClick={handleVerifyPayment}
                              disabled={isVerifyingPayment || isSubmittingOtp}
                              className="px-3.5 py-2.5 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-750 text-stone-800 dark:text-stone-200 text-xs font-bold rounded-xl transition border border-stone-300 dark:border-stone-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              title="Interroger directement la passerelle pour vérifier si le paiement a été validé"
                            >
                              {isVerifyingPayment ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>Vérification...</span>
                                </>
                              ) : (
                                <>
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>Vérifier mon paiement</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={handleSubmitOTP}
                              disabled={isSubmittingOtp || isVerifyingPayment || !otpCode.trim()}
                              className="px-5 py-2.5 bg-[#009E49] hover:bg-[#00853e] text-white text-xs font-bold rounded-xl transition shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50"
                            >
                              {isSubmittingOtp ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  <span>Validation en cours...</span>
                                </>
                              ) : (
                                <>
                                  <ShieldCheck className="w-4 h-4" />
                                  <span>Valider le paiement</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  )}

                  {/* Panel Merchant Setup Notice if credentials missing */}
                  {merchantNotice && activeTx && !showOtpInput && (
                    <div className="bg-amber-500/10 border border-amber-500/30 p-4 rounded-2xl text-xs space-y-2 text-stone-800 dark:text-stone-200 animate-in fade-in">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-bold">
                          <Info className="w-4 h-4 flex-shrink-0" />
                          <span>Commande enregistrée n° {activeTx.id}</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleVerifyPayment}
                          disabled={isVerifyingPayment}
                          className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {isVerifyingPayment ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3 h-3" />
                          )}
                          <span>Vérifier mon paiement</span>
                        </button>
                      </div>
                      <p className="text-[11px] leading-relaxed text-stone-600 dark:text-stone-300">
                        Votre demande pour <strong>{activeTx.planName}</strong> ({activeTx.amount} {activeTx.currency}) a bien été enregistrée sur le serveur de BlocMonde TV 26 avec le statut <code>EN ATTENTE DE CONFIGURATION MARCHANDE</code>.
                      </p>
                      <div className="p-2.5 bg-white/70 dark:bg-stone-900/70 rounded-xl border border-amber-500/20 text-[11px] font-mono text-stone-700 dark:text-stone-300 space-y-1">
                        <p className="font-bold text-amber-600 dark:text-amber-400">Pour l'Administrateur BlocMonde TV 26 :</p>
                        <p>Renseignez les variables d'environnement dans le panneau Secrets / .env :</p>
                        <ul className="list-disc pl-4 space-y-0.5">
                          <li><code>CINETPAY_API_KEY</code> & <code>CINETPAY_SITE_ID</code> (UEMOA / Sahel)</li>
                          <li>ou <code>LIGDICASH_API_KEY</code> & <code>LIGDICASH_AUTH_TOKEN</code> (Passerelle Burkina Faso)</li>
                        </ul>
                      </div>
                      <p className="text-[10px] text-stone-500 dark:text-stone-400 italic">
                        🔒 Règle de déontologie : Aucun paiement simulé ou accès gratuit indu n'est autorisé en production. L'accès sera activé automatiquement dès confirmation réelle par le prestataire.
                      </p>
                    </div>
                  )}

                  {/* Status Polling and Redirection Button */}
                  {paymentRedirectUrl && (
                    <div className="bg-[#009E49]/10 border border-[#009E49]/30 p-4 rounded-2xl text-xs space-y-2 text-stone-800 dark:text-stone-200 animate-in fade-in">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-[#009E49] font-bold">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Session de paiement en cours...</span>
                        </div>
                        <a
                          href={paymentRedirectUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 bg-[#009E49] hover:bg-[#00853e] text-white text-[11px] font-bold rounded-lg flex items-center gap-1.5"
                        >
                          <span>Accéder au portail sécurisé</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                      <p className="text-[11px] text-stone-600 dark:text-stone-300">
                        Veuillez valider le paiement sur votre téléphone (invite USSD, code OTP ci-dessus ou validation application). Dès confirmation officielle, votre accès sera activé automatiquement sans rechargement.
                      </p>
                    </div>
                  )}

                  {/* Gestion des erreurs et Erreurs Réseau (fetch failed) avec bouton Réessayer */}
                  {errorMessage && (
                    <div className="bg-[#EF2B2D]/10 border border-[#EF2B2D]/30 p-3 rounded-xl text-xs text-[#EF2B2D] space-y-2 animate-in fade-in">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 flex-shrink-0" />
                          <span>{errorMessage}</span>
                        </div>
                        {hasNetworkError && (
                          <div className="flex items-center gap-2 ml-auto">
                            <button
                              type="button"
                              onClick={handleRetry}
                              disabled={isProcessing || isSubmittingOtp}
                              className="px-3 py-1 bg-[#EF2B2D] hover:bg-[#d42426] text-white text-[11px] font-bold rounded-lg flex items-center gap-1.5 transition flex-shrink-0 cursor-pointer disabled:opacity-50"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Réessayer</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Bouton d'action initial (si OTP non encore affiché) */}
                  {!showOtpInput && (
                    <div className="pt-2 flex items-center justify-between gap-3 flex-wrap">
                      <p className="text-[10px] text-stone-500 max-w-xs">
                        🔒 Transaction certifiée par l'administration BlocMonde TV 26. Déblocage conditionné à la validation effective de l'opérateur.
                      </p>
                      <button
                        type="submit"
                        disabled={isProcessing || isPollingStatus}
                        className="px-6 py-2.5 bg-[#009E49] hover:bg-[#00853e] text-white text-xs font-bold rounded-xl transition shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50 ml-auto"
                      >
                        {isProcessing ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Vérification serveur...</span>
                          </>
                        ) : (
                          <>
                            <span>Initier le paiement ({selectedPlan.price.toLocaleString("fr-FR")} {selectedPlan.currency})</span>
                            <ArrowRight className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </form>
              )}
            </>
          )}
        </div>
      )}
        </div>
      </div>
    </div>
  );
};
