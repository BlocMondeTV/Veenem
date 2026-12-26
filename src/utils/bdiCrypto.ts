// Utilitaires E2EE Web Crypto API native pour BDI CONNECT
// - ECDH P-256 pour dérivation de clé partagée
// - AES-GCM 256 bits authentifié pour chiffrement de bout en bout
// - Clé privée stockée non extractible dans IndexedDB (jamais envoyée au serveur)

const DB_NAME = "veenem_bdi_e2ee_keystore_v1";
const STORE_NAME = "keys";
const KEY_ID = "active_ecdh_keypair";

export interface BdiE2eeKeyInfo {
  fingerprintSha256: string;
  publicKeyJwk: JsonWebKey;
  createdAt: string;
}

export interface BdiE2eeEnvelope {
  id: string;
  compartment: "civil" | "military";
  channel: string;
  senderEmail: string;
  senderName: string;
  senderPublicKeyJwk: JsonWebKey;
  senderFingerprint: string;
  recipientPublicKeyJwk?: JsonWebKey;
  algorithm: "ECDH-P256+AES-GCM-256";
  ivBase64: string;
  ciphertextBase64: string;
  priority: "NORMALE" | "PRIORITAIRE" | "URGENTE";
  createdAt: string;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function bufferToHexFingerprint(buf: ArrayBuffer): string {
  const hex = Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join("");
  return hex.match(/.{1,4}/g)?.join(":") || hex;
}

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Impossible d'ouvrir IndexedDB."));
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error || new Error("Lecture IndexedDB échouée."));
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Écriture IndexedDB échouée."));
  });
}

interface StoredKeyRecord {
  keyPair: CryptoKeyPair;
  publicKeyJwk: JsonWebKey;
  fingerprintSha256: string;
  createdAt: string;
}

export async function computePublicKeyFingerprint(publicKeyJwk: JsonWebKey): Promise<string> {
  const canonical = JSON.stringify({
    crv: publicKeyJwk.crv,
    kty: publicKeyJwk.kty,
    x: publicKeyJwk.x,
    y: publicKeyJwk.y,
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return bufferToHexFingerprint(digest);
}

export async function getOrCreateLocalKeyPair(forceRotate = false): Promise<{
  keyPair: CryptoKeyPair;
  info: BdiE2eeKeyInfo;
}> {
  if (typeof window === "undefined" || !window.isSecureContext || !window.crypto?.subtle) {
    throw new Error("Contexte sécurisé HTTPS requis pour Web Crypto API.");
  }

  if (!forceRotate) {
    const existing = await idbGet<StoredKeyRecord>(KEY_ID);
    if (existing?.keyPair?.privateKey && existing?.publicKeyJwk) {
      return {
        keyPair: existing.keyPair,
        info: {
          fingerprintSha256: existing.fingerprintSha256,
          publicKeyJwk: existing.publicKeyJwk,
          createdAt: existing.createdAt,
        },
      };
    }
  }

  // extractable: false garantit que la clé privée ne peut JAMAIS être exportée en dehors de l'appareil
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveKey"]
  );
  const publicKeyJwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
  const fingerprintSha256 = await computePublicKeyFingerprint(publicKeyJwk);
  const createdAt = new Date().toISOString();

  await idbSet<StoredKeyRecord>(KEY_ID, {
    keyPair,
    publicKeyJwk,
    fingerprintSha256,
    createdAt,
  });

  return {
    keyPair,
    info: { fingerprintSha256, publicKeyJwk, createdAt },
  };
}

export async function deriveAesGcmKey(
  myPrivateKey: CryptoKey,
  peerPublicKeyJwk: JsonWebKey
): Promise<CryptoKey> {
  const peerPublicKey = await crypto.subtle.importKey(
    "jwk",
    peerPublicKeyJwk,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );
  return crypto.subtle.deriveKey(
    { name: "ECDH", public: peerPublicKey },
    myPrivateKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptE2eeMessage(
  plaintext: string,
  myPrivateKey: CryptoKey,
  peerPublicKeyJwk: JsonWebKey
): Promise<{ ivBase64: string; ciphertextBase64: string }> {
  const aesKey = await deriveAesGcmKey(myPrivateKey, peerPublicKeyJwk);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aesKey, encoded);
  return {
    ivBase64: arrayBufferToBase64(iv.buffer),
    ciphertextBase64: arrayBufferToBase64(encrypted),
  };
}

export async function decryptE2eeMessage(
  ivBase64: string,
  ciphertextBase64: string,
  myPrivateKey: CryptoKey,
  senderPublicKeyJwk: JsonWebKey
): Promise<string> {
  const aesKey = await deriveAesGcmKey(myPrivateKey, senderPublicKeyJwk);
  const iv = new Uint8Array(base64ToArrayBuffer(ivBase64));
  const ciphertext = base64ToArrayBuffer(ciphertextBase64);
  const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, aesKey, ciphertext);
  return new TextDecoder().decode(decrypted);
}
