/**
 * Veenem — BlocMonde TV 26 Notifications & Web Push Manager
 * Real Web Push protocol integration, Service Worker push listener, and audio alerts.
 */

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export interface NotificationStatus {
  isSupported: boolean;
  permission: NotificationPermission | "unsupported";
}

export class NotificationHelper {
  private static readonly STORAGE_KEY = "veenem_notifications_enabled";

  public static isSupported(): boolean {
    return typeof window !== "undefined" && "Notification" in window;
  }

  public static getPermission(): string {
    if (!this.isSupported()) return "unsupported";
    return Notification.permission;
  }

  public static getStatus(): NotificationStatus {
    if (!this.isSupported()) {
      return { isSupported: false, permission: "unsupported" };
    }
    return {
      isSupported: true,
      permission: Notification.permission,
    };
  }

  public static getDetailedStatus() {
    if (typeof window === "undefined") {
      return {
        isSupported: false,
        pushSupported: false,
        permission: "unsupported" as const,
        isIos: false,
        isStandalone: false,
        needsInstallForIosPush: false,
      };
    }
    const ua = navigator.userAgent || "";
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const isStandalone =
      Boolean((navigator as any).standalone) ||
      Boolean(window.matchMedia?.("(display-mode: standalone)")?.matches);
    const pushSupported = "serviceWorker" in navigator && "PushManager" in window;
    const isSupported = "Notification" in window;
    return {
      isSupported,
      pushSupported,
      permission: isSupported ? Notification.permission : ("unsupported" as const),
      isIos,
      isStandalone,
      needsInstallForIosPush: isIos && !isStandalone,
    };
  }

  public static async requestPermission(userId = "anonymous_user"): Promise<boolean> {
    if (!this.isSupported()) return false;

    try {
      const permission = await Notification.requestPermission();
      if (permission === "granted") {
        localStorage.setItem(this.STORAGE_KEY, "true");
        // Auto-subscribe to Web Push via Service Worker (skips silently on non-standalone iOS)
        const details = this.getDetailedStatus();
        if (details.pushSupported && !details.needsInstallForIosPush) {
          await this.subscribeToPush(userId);
        }
        return true;
      }
    } catch (e) {
      console.warn("Notification permission request failed:", e);
    }
    return false;
  }

  public static isEnabled(): boolean {
    if (!this.isSupported()) return false;
    return Notification.permission === "granted";
  }

  public static sendNotification(title: string, body: string, url?: string): void {
    if (!this.isEnabled()) return;
    this.send(title, { body, url });
  }

  public static async subscribeToPush(userId = "anonymous_user", preferences?: any): Promise<boolean> {
    if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      return false;
    }

    try {
      // 1. Get or register service worker
      let registration = await navigator.serviceWorker.getRegistration();
      if (!registration) {
        registration = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });
      }
      await navigator.serviceWorker.ready;

      // 2. Fetch server VAPID public key
      const resKey = await fetch("/api/push/vapid-public-key");
      if (!resKey.ok) return false;
      const { publicKey } = await resKey.json();
      if (!publicKey) return false;

      // 3. Subscribe with PushManager
      const convertedKey = urlBase64ToUint8Array(publicKey) as unknown as BufferSource;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: convertedKey,
      });

      // 4. Send subscription to server
      const resSub = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscription: subscription.toJSON(),
          user_id: userId,
          preferences,
          user_agent: navigator.userAgent,
        }),
      });

      return resSub.ok;
    } catch (err) {
      console.warn("Web Push subscription error:", err);
      return false;
    }
  }

  public static async unsubscribeFromPush(): Promise<boolean> {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return false;
    }

    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await subscription.unsubscribe();
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        return true;
      }
    } catch (e) {
      console.warn("Unsubscribe push error:", e);
    }
    return false;
  }

  public static async isPushSubscribed(): Promise<boolean> {
    if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      return false;
    }
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      return !!subscription;
    } catch {
      return false;
    }
  }

  // Cache mémoire de déduplication des notifications (fenêtre de 15s par tag)
  private static recentTags = new Map<string, number>();

  public static async send(
    title: string,
    options: {
      body: string;
      tag?: string;
      icon?: string;
      badge?: string;
      url?: string;
      vibrate?: number[];
    }
  ): Promise<boolean> {
    if (!this.isEnabled()) return false;

    const tag = options.tag || "veenem-notification";
    const now = Date.now();
    const lastSent = this.recentTags.get(tag);
    if (lastSent && now - lastSent < 15000) {
      // Déduplication active : notification ignorée car identique et trop rapprochée (< 15s)
      return false;
    }
    this.recentTags.set(tag, now);

    // Nettoyage régulier des anciens tags (> 60s)
    if (this.recentTags.size > 50) {
      for (const [key, timestamp] of this.recentTags.entries()) {
        if (now - timestamp > 60000) {
          this.recentTags.delete(key);
        }
      }
    }

    const defaultIcon = "/pwa-192x192.png";
    const defaultBadge = "/logo-bmt26.png";

    const notificationOptions: any = {
      body: options.body,
      icon: options.icon || defaultIcon,
      badge: options.badge || defaultBadge,
      tag,
      vibrate: options.vibrate || [200, 100, 200],
      data: {
        url: options.url || "/",
        timestamp: Date.now(),
      },
    };

    if ("serviceWorker" in navigator) {
      try {
        const registration = await navigator.serviceWorker.ready;
        if (registration && "showNotification" in registration) {
          await registration.showNotification(title, notificationOptions);
          return true;
        }
      } catch (e) {}
    }

    try {
      new Notification(title, notificationOptions);
      return true;
    } catch (e) {
      return false;
    }
  }

  // Play official Faso alert chime (Web Audio API)
  public static playAlertSound(): void {
    if (typeof window === "undefined") return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15); // A5

      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.45);
    } catch {}
  }
}

export const NotificationManager = NotificationHelper;
