import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { onIdTokenChanged, User as FirebaseUser } from "firebase/auth";
import {
  auth,
  UserProfile,
  AppUserRole,
  syncUserProfile,
  updateUserRole,
  signInAsGuest,
  signInWithGoogle,
  loginWithEmail,
  registerWithEmail,
  logOut,
  validateFirestoreConnection,
} from "./index";
import { setInMemoryFirebaseIdToken, clearInMemoryAdminSession } from "../utils/adminSession";

interface AuthContextType {
  user: FirebaseUser | null;
  profile: UserProfile | null;
  role: AppUserRole;
  isAnonymous: boolean;
  isLoading: boolean;
  isCloudConnected: boolean;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  setUserRoleState: (role: AppUserRole) => Promise<void>;
  loginGuest: (role?: AppUserRole) => Promise<UserProfile>;
  loginGoogle: (role?: AppUserRole) => Promise<UserProfile>;
  loginWithPassword: (email: string, pass: string) => Promise<UserProfile>;
  registerWithPassword: (
    email: string,
    pass: string,
    displayName: string,
    role?: AppUserRole,
    extras?: { firstName?: string; lastName?: string; country?: string; city?: string }
  ) => Promise<UserProfile>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [role, setRole] = useState<AppUserRole>("public");
  const [isLoading, setIsLoading] = useState(true);
  const [isCloudConnected, setIsCloudConnected] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  useEffect(() => {
    let mounted = true;

    const checkConnection = (force = false) => {
      validateFirestoreConnection(force).then((connected) => {
        if (!mounted) return;
        setIsCloudConnected(connected);
      });
    };

    checkConnection(false);

    const handleOnline = () => {
      checkConnection(true);
    };
    const handleOffline = () => {
      if (mounted) setIsCloudConnected(false);
    };

    if (typeof window !== "undefined") {
      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);
    }

    const unsubscribe = onIdTokenChanged(auth, (fbUser) => {
      setUser(fbUser);
      if (fbUser) {
        fbUser
          .getIdToken()
          .then((token) => {
            if (mounted) setInMemoryFirebaseIdToken(token);
          })
          .catch(() => {});

        const localFallback: UserProfile = {
          uid: fbUser.uid,
          email: fbUser.email,
          displayName: fbUser.displayName || (fbUser.isAnonymous ? "Citoyen Souverain" : "Utilisateur BMT26"),
          photoURL: fbUser.photoURL,
          isAnonymous: fbUser.isAnonymous,
          role,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        setProfile((prev) => prev || localFallback);
        setIsLoading(false);

        syncUserProfile(fbUser, role)
          .then((userProf) => {
            if (!mounted) return;
            setProfile(userProf);
            setRole(userProf.role);
          })
          .catch((e) => {
            console.warn("Could not sync profile with Firestore:", e);
          });
      } else {
        setInMemoryFirebaseIdToken(null);
        clearInMemoryAdminSession();
        setProfile(null);
        setIsLoading(false);
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
      if (typeof window !== "undefined") {
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
      }
    };
  }, []);

  const setUserRoleState = async (newRole: AppUserRole) => {
    setRole(newRole);
    if (user && profile) {
      try {
        await updateUserRole(user.uid, newRole);
        setProfile((prev) => (prev ? { ...prev, role: newRole } : null));
      } catch (err) {
        console.warn("Unable to persist role change to Firestore:", err);
      }
    }
  };

  const loginGuest = async (desiredRole: AppUserRole = "public") => {
    const prof = await signInAsGuest(desiredRole);
    setProfile(prof);
    setRole(prof.role);
    return prof;
  };

  const loginGoogle = async (desiredRole: AppUserRole = "public") => {
    const prof = await signInWithGoogle(desiredRole);
    setProfile(prof);
    setRole(prof.role);
    return prof;
  };

  const loginWithPassword = async (email: string, pass: string) => {
    const prof = await loginWithEmail(email, pass);
    setProfile(prof);
    setRole(prof.role);
    return prof;
  };

  const registerWithPassword = async (
    email: string,
    pass: string,
    displayName: string,
    desiredRole: AppUserRole = "public",
    extras?: { firstName?: string; lastName?: string; country?: string; city?: string }
  ) => {
    const prof = await registerWithEmail(email, pass, displayName, desiredRole, extras);
    setProfile(prof);
    setRole(prof.role);
    return prof;
  };

  const logout = async () => {
    setInMemoryFirebaseIdToken(null);
    clearInMemoryAdminSession();
    await logOut();
    setUser(null);
    setProfile(null);
    setRole("public");
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        role,
        isAnonymous: user?.isAnonymous ?? false,
        isLoading,
        isCloudConnected,
        authModalOpen,
        setAuthModalOpen,
        setUserRoleState,
        loginGuest,
        loginGoogle,
        loginWithPassword,
        registerWithPassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
