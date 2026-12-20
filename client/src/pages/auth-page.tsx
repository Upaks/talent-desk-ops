import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Link, Redirect } from "wouter";
import { Loader2, Eye, EyeOff } from "lucide-react";
import { useState, useCallback } from "react";
import { Turnstile } from "@/components/ui/turnstile";
import { useToast } from "@/hooks/use-toast";
import { AuthShell, AuthHeading, authUi } from "@/components/auth/auth-shell";

const loginSchema = z.object({
  email: z.string().email("Enter your email address"),
  password: z.string().min(1, "Enter your password"),
});

// No password at sign-up: the confirmation email lets the owner of the mailbox choose it.
const registerSchema = z.object({
  fullName: z.string().min(2, "Full name is required").max(200),
  email: z.string().email("Invalid email address"),
  workspaceName: z.string().min(2, "Give your company or team a name").max(200),
});

export default function AuthPage() {
  const { user, loginMutation, registerMutation } = useAuth();
  const { toast } = useToast();
  const [isRegister, setIsRegister] = useState(false);
  const [capNonce, setCapNonce] = useState(0); // a CAPTCHA answer works once: show a fresh one after every attempt
  const [showLoginPassword, setShowLoginPassword] = useState(false);
    
  // CAPTCHA token state
  const [loginCaptchaToken, setLoginCaptchaToken] = useState<string | null>(null);
  const [registerCaptchaToken, setRegisterCaptchaToken] = useState<string | null>(null);
  
  // CAPTCHA handlers
  const handleLoginCaptchaVerify = useCallback((token: string) => {
    setLoginCaptchaToken(token);
  }, []);
  
  const handleRegisterCaptchaVerify = useCallback((token: string) => {
    setRegisterCaptchaToken(token);
  }, []);
  
  const handleCaptchaError = useCallback(() => {
    toast({
      title: "CAPTCHA Error",
      description: "Failed to load CAPTCHA. Please refresh the page.",
      variant: "destructive",
    });
  }, [toast]);
  
  const handleCaptchaExpire = useCallback(() => {
    setLoginCaptchaToken(null);
    setRegisterCaptchaToken(null);
  }, []);
  
  const loginForm = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const registerForm = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: "",
      email: "",
      workspaceName: "",
    },
  });

  const switchToRegister = () => {
    loginForm.reset();
    setLoginCaptchaToken(null);
    setIsRegister(true);
  };

  const switchToLogin = () => {
    registerForm.reset();
    setRegisterCaptchaToken(null);
    setIsRegister(false);
  };

  const onLoginSubmit = (values: z.infer<typeof loginSchema>) => {
    if (!loginCaptchaToken) {
      toast({
        title: "CAPTCHA Required",
        description: "Please complete the CAPTCHA verification.",
        variant: "destructive",
      });
      return;
    }
    loginMutation.mutate({
      ...values,
      captchaToken: loginCaptchaToken,
    }, { onSettled: () => { setLoginCaptchaToken(null); setCapNonce((n) => n + 1); } });
  };

  const onRegisterSubmit = (values: z.infer<typeof registerSchema>) => {
    if (!registerCaptchaToken) {
      toast({
        title: "CAPTCHA Required",
        description: "Please complete the CAPTCHA verification.",
        variant: "destructive",
      });
      return;
    }
    registerMutation.mutate({
      ...values,
      captchaToken: registerCaptchaToken,
    }, { onSettled: () => { setRegisterCaptchaToken(null); setCapNonce((n) => n + 1); } });
  };

  // Redirect to dashboard if user is already logged in (or back to the invitation they were opening)
  if (user) {
    let next = "/dashboard";
    try { const n = sessionStorage.getItem("hireos.next"); if (n) sessionStorage.removeItem("hireos.next");
    if (n && /^\/invite\/[A-Za-z0-9_-]{32,200}$/.test(n)) next = n; } catch { /* ignore */ }
    return <Redirect to={next} />;
  }

  const msg = "mt-1.5 text-[13px] leading-snug text-[var(--lp-signal)]";
  const spinner = (text: string) => (<><Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />{text}</>);

  return (
    <AuthShell showcase>
      {!isRegister ? (
        <div key="login">
          <AuthHeading title="Sign in">Welcome back. Pick up your hiring where you left it.</AuthHeading>
          {new URLSearchParams(window.location.search).get("reset") === "1" && <p role="status" className="-mt-4 mb-6 text-[14px] text-[var(--lp-green)]">Your password is changed. Sign in with the new one.</p>}
          <Form {...loginForm}>
            <form onSubmit={loginForm.handleSubmit(onLoginSubmit)} className="space-y-5" key="login-form" noValidate>
              <FormField control={loginForm.control} name="email" render={({ field }) => (
                <FormItem className="space-y-0">
                  <FormLabel className={authUi.label}>Email</FormLabel>
                  <FormControl><Input type="email" autoComplete="username" placeholder="you@company.com" {...field} className={authUi.input} /></FormControl>
                  <FormMessage className={msg} />
                </FormItem>
              )} />
              <FormField control={loginForm.control} name="password" render={({ field }) => (
                <FormItem className="space-y-0">
                  <FormLabel className={authUi.label}>Password</FormLabel>
                  <div className="relative">
                    <FormControl>
                      <Input type={showLoginPassword ? "text" : "password"} autoComplete="current-password" {...field} className={`${authUi.input} pr-11`} />
                    </FormControl>
                      <button type="button" onClick={() => setShowLoginPassword(!showLoginPassword)} aria-label={showLoginPassword ? "Hide password" : "Show password"} aria-pressed={showLoginPassword}
                        className="lp-focus absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center text-[var(--lp-muted)] transition-colors hover:text-[var(--lp-ink)]">
                        {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                  </div>
                  <FormMessage className={msg} />
                </FormItem>
              )} />
              <p className="-mt-2 text-right text-[13px]"><Link href="/auth/forgot" className={authUi.link}>Forgot your password?</Link></p>
              <div className="min-h-[65px]">
                <Turnstile key={"l" + capNonce} onVerify={handleLoginCaptchaVerify} onError={handleCaptchaError} onExpire={handleCaptchaExpire} theme="light" />
              </div>
              <Button type="submit" className={authUi.button} disabled={loginMutation.isPending || !loginCaptchaToken}>
                {loginMutation.isPending ? spinner("Signing in…") : "Sign in"}
              </Button>
            </form>
          </Form>
          <p className="mt-8 text-[14px] text-[var(--lp-muted)]">
            New to HireOS?{" "}
            <button type="button" onClick={switchToRegister} className={authUi.link}>Create a workspace</button>
          </p>
        </div>
      ) : (
        <div key="register">
          <AuthHeading title="Create your workspace">One workspace for your whole hiring team. You can invite people once you are in.</AuthHeading>
          <Form {...registerForm}>
            <form onSubmit={registerForm.handleSubmit(onRegisterSubmit)} className="space-y-5" key="register-form" noValidate>
              <FormField control={registerForm.control} name="fullName" render={({ field }) => (
                <FormItem className="space-y-0">
                  <FormLabel className={authUi.label}>Full name</FormLabel>
                  <FormControl><Input autoComplete="name" placeholder="Ada Lovelace" {...field} className={authUi.input} /></FormControl>
                  <FormMessage className={msg} />
                </FormItem>
              )} />
              <FormField control={registerForm.control} name="email" render={({ field }) => (
                <FormItem className="space-y-0">
                  <FormLabel className={authUi.label}>Work email</FormLabel>
                  <FormControl><Input type="email" autoComplete="email" placeholder="ada@company.com" {...field} className={authUi.input} /></FormControl>
                  <FormMessage className={msg} />
                </FormItem>
              )} />
              <FormField control={registerForm.control} name="workspaceName" render={({ field }) => (
                <FormItem className="space-y-0">
                  <FormLabel className={authUi.label}>Company or team name</FormLabel>
                  <FormControl><Input autoComplete="organization" placeholder="Acme Recruiting" {...field} className={authUi.input} /></FormControl>
                  <FormMessage className={msg} />
                </FormItem>
              )} />
              <p className={authUi.note}>We will email you a link to confirm your address and choose your password.</p>
              <div className="min-h-[65px]">
                <Turnstile key={"r" + capNonce} onVerify={handleRegisterCaptchaVerify} onError={handleCaptchaError} onExpire={handleCaptchaExpire} theme="light" />
              </div>
              <Button type="submit" className={authUi.button} disabled={registerMutation.isPending || !registerCaptchaToken}>
                {registerMutation.isPending ? spinner("Creating account…") : "Create account"}
              </Button>
            </form>
          </Form>
          <p className="mt-8 text-[14px] text-[var(--lp-muted)]">
            Already have an account?{" "}
            <button type="button" onClick={switchToLogin} className={authUi.link}>Sign in</button>
          </p>
        </div>
      )}
    </AuthShell>
  );
}
