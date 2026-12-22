import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from "react";
import { useUser, useAuth, useClerk } from "@clerk/react";
import { useSavedListings } from "@/hooks/use-saved-listings";
import { posthog } from "@/lib/posthog";
import { trackSignUp } from "@/lib/analytics";
import { clerkSignInConfigured } from "@/lib/clerk-config";
import { saveSearchNow, stashPendingSearch, takePendingListing, takePendingSearch } from "@/lib/pending-search";

interface SavedSearch {
  id: number;
  name: string;
  filters: Record<string, unknown>;
  createdAt: string;
}

interface AuthContextType {
  user: {
    id: string;
    email: string | null;
    firstName: string | null;
    lastName: string | null;
    profileImageUrl: string | null;
  } | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: () => void;
  logout: () => void;
  savedIds: Set<string>;
  savedCount: number;
  isSaved: (id: string | number) => boolean;
  toggleSave: (id: string | number) => Promise<boolean>;
  messageCount: number;
  savedSearches: SavedSearch[];
  refreshSavedSearches: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  // Prerender runs in Node with no ClerkProvider. useUser() throws there even
  // when the publishable key was inlined at build time.
  if (typeof window === "undefined" || !clerkSignInConfigured()) {
    return <LocalAuthProvider>{children}</LocalAuthProvider>;
  }

  return <ClerkAuthProvider>{children}</ClerkAuthProvider>;
}

function LocalAuthProvider({ children }: { children: ReactNode }) {
  const [savedIds] = useState(() => new Set<string>());
  const noopAuth = useCallback(() => {}, []);
  const toggleSave = useCallback(async () => false, []);

  return (
    <AuthContext.Provider
      value={{
        user: null,
        isLoading: false,
        isAuthenticated: false,
        login: noopAuth,
        logout: noopAuth,
        savedIds,
        savedCount: 0,
        isSaved: () => false,
        toggleSave,
        messageCount: 0,
        savedSearches: [],
        refreshSavedSearches: noopAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

function ClerkAuthProvider({ children }: { children: ReactNode }) {
  const { user: clerkUser, isLoaded } = useUser();
  const { isSignedIn } = useAuth();
  const { openSignIn, signOut } = useClerk();

  const isAuthenticated = !!isSignedIn;
  const saved = useSavedListings(isAuthenticated);
  const [messageCount, setMessageCount] = useState(0);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);

  const mappedUser = clerkUser
    ? {
        id: clerkUser.id,
        email: clerkUser.primaryEmailAddress?.emailAddress ?? null,
        firstName: clerkUser.firstName ?? null,
        lastName: clerkUser.lastName ?? null,
        profileImageUrl: clerkUser.imageUrl ?? null,
      }
    : null;

  const login = useCallback(() => {
    openSignIn();
  }, [openSignIn]);

  const logout = useCallback(() => {
    posthog.reset();
    signOut();
  }, [signOut]);

  const refreshSavedSearches = useCallback(() => {
    if (!isAuthenticated) {
      setSavedSearches([]);
      return;
    }
    fetch("/api/user/searches", { credentials: "include" })
      .then((r) => r.ok ? r.json() : null)
      .then((data) => {
        if (data?.searches) setSavedSearches(data.searches.slice(0, 5));
      })
      .catch(() => {});
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isLoaded) return;

    if (!isAuthenticated || !clerkUser) {
      posthog.reset();
      return;
    }

    posthog.identify(clerkUser.id);
    const createdAt = clerkUser.createdAt instanceof Date
      ? clerkUser.createdAt.getTime()
      : typeof clerkUser.createdAt === "number"
        ? clerkUser.createdAt
        : Date.parse(String(clerkUser.createdAt ?? ""));
    if (Number.isFinite(createdAt) && Date.now() - createdAt < 10 * 60 * 1000) {
      trackSignUp({ method: "clerk", dedupeKey: clerkUser.id });
    }
  }, [clerkUser?.id, isAuthenticated, isLoaded]);

  useEffect(() => {
    if (!isAuthenticated) {
      setMessageCount(0);
      setSavedSearches([]);
      return;
    }
    fetch("/api/user/messages", { credentials: "include" })
      .then((r) => r.ok ? r.json() : null)
      .then((data) => {
        if (data?.messages) {
          setMessageCount(data.messages.filter((m: { read: boolean }) => !m.read).length);
        }
      })
      .catch(() => {});
    refreshSavedSearches();
  }, [isAuthenticated, refreshSavedSearches]);

  // Finish a save the guest started before Clerk sign-in.
  useEffect(() => {
    if (!isAuthenticated) return;
    const pendingSearch = takePendingSearch();
    if (pendingSearch) {
      void saveSearchNow(pendingSearch).then((result) => {
        if (!result.ok) {
          stashPendingSearch(pendingSearch);
          return;
        }
        refreshSavedSearches();
        window.dispatchEvent(new CustomEvent("mrv-search-saved"));
      });
    }
    const pendingListing = takePendingListing();
    if (pendingListing) void saved.toggleSave(pendingListing);
  }, [isAuthenticated, refreshSavedSearches, saved.toggleSave]);

  return (
    <AuthContext.Provider
      value={{
        user: mappedUser,
        isLoading: !isLoaded,
        isAuthenticated,
        login,
        logout,
        savedIds: saved.savedIds,
        savedCount: saved.savedIds.size,
        isSaved: saved.isSaved,
        toggleSave: saved.toggleSave,
        messageCount,
        savedSearches,
        refreshSavedSearches,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAppAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAppAuth must be used within AuthProvider");
  return ctx;
}
