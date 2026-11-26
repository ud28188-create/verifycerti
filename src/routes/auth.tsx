import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, LockKeyhole, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Administrator sign in | CertiVerify" },
      { name: "description", content: "Secure administrator sign in for certificate management." },
      { property: "og:title", content: "Administrator sign in | CertiVerify" },
      { property: "og:description", content: "Secure access to certificate and brand management." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const signIn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      toast.error("Enter your email and password.");
      return;
    }
    setSubmitting(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setSubmitting(false);
    if (error) {
      toast.error("Sign-in failed. Check your details and try again.");
      return;
    }
    void navigate({ to: "/admin" });
  };

  return (
    <main className="min-h-screen bg-background px-5 py-12 text-foreground sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden="true" /> Public verification
        </Link>
        <div className="mx-auto mt-16 max-w-md border-t-2 border-primary pt-7">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-md bg-primary text-primary-foreground"><ShieldCheck className="size-5" /></span>
            <div><p className="font-semibold">CertiVerify</p><p className="text-xs text-muted-foreground">Administrator access</p></div>
          </div>
          <h1 className="mt-10 font-serif text-3xl">Sign in</h1>
          <p className="mt-2 text-sm text-muted-foreground">Use the administrator account provided by the platform owner.</p>

          <form onSubmit={(event) => void signIn(event)} className="mt-8 space-y-5">
            <div className="space-y-2">
              <Label htmlFor="admin-email">Email</Label>
              <Input id="admin-email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-password">Password</Label>
              <Input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
            </div>
            <Button type="submit" disabled={submitting} className="w-full">
              <LockKeyhole aria-hidden="true" /> {submitting ? "Signing in…" : "Sign in securely"}
            </Button>
          </form>
          <p className="mt-5 text-xs leading-5 text-muted-foreground">Administrator accounts are managed privately. Public registration is disabled.</p>
        </div>
      </div>
    </main>
  );
}