import { createContext, ReactNode, useContext, useEffect, useLayoutEffect, useState } from "react";
import { useQuery, useMutation, UseMutationResult } from "@tanstack/react-query";
import { apiJson, setMfaRequiredHandler, setWorkspace } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

export interface Membership { accountId: string; accountName: string; role: string }
/** The signed-in person, in the shape the screens use. `id` is a UUID string now. */
export interface AppUser {
  id: string; email: string; username: string; fullName: string;
  role: string; accountId: string | null; accountName: string | null;
  aal: "aal1" | "aal2"; memberships: Membership[];
  /** Roles at director and above must confirm with an authenticator app before using the app. */
  needsMfa: boolean;
}
const MFA_ROLES = ["admin", "ceo", "coo", "director"];

interface LoginData { email: string; password: string; captchaToken: string }
interface RegisterData { email: string; fullName: string; workspaceName: string; captchaToken: string }

type AuthContextType = {
  user: AppUser | null;
  isLoading: boolean;
  error: Error | null;
  loginMutation: UseMutationResult<unknown, Error, LoginData>;
  logoutMutation: UseMutationResult<void, Error, void>;
  registerMutation: UseMutationResult<unknown, Error, RegisterData>;
  refreshUser: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextType | null>(null);
export const ME_KEY = "/api/auth/me";

function shape(me: any): AppUser | null {
  if (!me?.user) return null;
  const role = me.role ?? "";
  return {
    id: me.user.id, email: me.user.email, username: me.user.email, fullName: me.user.fullName || me.user.email,
    role, accountId: me.activeAccountId ?? null, accountName: (me.memberships ?? []).find((m: Membership) => m.accountId === me.activeAccountId)?.accountName ?? null,
    aal: me.aal, memberships: me.memberships ?? [], needsMfa: MFA_ROLES.includes(role) && me.aal !== "aal2",
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const [mfaForced, setMfaForced] = useState(false);
  const { data: user0, error, isLoading, refetch } = useQuery<AppUser | null>({
    queryKey: [ME_KEY],
    queryFn: async () => {
      try { return shape(await apiJson("GET", ME_KEY)); }
      catch (e: any) { if (e?.status === 401) return null; throw e; }
    },
  });
  const user = user0 && mfaForced && user0.aal !== "aal2" ? { ...user0, needsMfa: true } : user0;
  // a 403 "mfa_required" from any call sends the person to the authenticator step
  useEffect(() => { setMfaRequiredHandler(() => setMfaForced(true)); return () => setMfaRequiredHandler(null); }, []);
  useEffect(() => { if (user0?.aal === "aal2") setMfaForced(false); }, [user0?.aal]);
  // the server decides which workspace a request acts in; keep the header in step with it
  // (a layout effect runs before any page below this one starts fetching, so no request goes out with a stale workspace)
  useLayoutEffect(() => { setWorkspace(user?.accountId ?? null); }, [user?.accountId]);

  const fail = (title: string) => (e: Error) => toast({ title, description: e.message, variant: "destructive" });

  const loginMutation = useMutation({
    mutationFn: (c: LoginData) => apiJson("POST", "/api/auth/login", c),
    onSuccess: async () => {
      queryClient.clear(); // nothing from an earlier session may be shown
      setWorkspace(null); // a different person may be signing in on this browser: the server picks their workspace
      await refetch();
    },
    onError: fail("Login failed"),
  });

  const registerMutation = useMutation({
    mutationFn: (d: RegisterData) => apiJson("POST", "/api/auth/register", d),
    onSuccess: () => toast({ title: "Check your email", description: "If this address can be registered, we sent a link to confirm it and choose your password." }),
    onError: fail("Registration failed"),
  });

  const logoutMutation = useMutation({
    mutationFn: async () => { await apiJson("POST", "/api/auth/logout"); },
    // always clear what is on screen, even if the network call failed (the cookies expire on their own)
    onSettled: () => {
      setWorkspace(null); setMfaForced(false);
      queryClient.clear();
      queryClient.setQueryData([ME_KEY], null);
      toast({ title: "Logged out", description: "You have been signed out." });
    },
  });

  return (
    <AuthContext.Provider value={{ user: user ?? null, isLoading, error: error as Error | null, loginMutation, logoutMutation, registerMutation, refreshUser: async () => { await refetch(); } }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
