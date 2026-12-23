// @ts-nocheck
// Where the staff invitation email (and a password-reset email) lands. Supabase signs the
// person in from the link; here they choose their password, then go to the dashboard.
import React, { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { KeyRound, Lock, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import AuthLayout from "@/components/AuthLayout";

const MIN_LENGTH = 8;

export default function SetPassword() {
  const navigate = useNavigate();
  const [session, setSession] = useState(undefined); // undefined = still checking the link
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // The link's token is turned into a session by the Supabase client; wait for it
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => { if (s) setSession(s); });
    supabase.auth.getSession().then(({ data }) => setSession((cur) => cur || data.session || null));
    const linkError = new URLSearchParams(window.location.hash.slice(1)).get("error_description");
    if (linkError) setError(linkError.replace(/\+/g, " "));
    return () => subscription.unsubscribe();
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (password.length < MIN_LENGTH) return setError(`Use at least ${MIN_LENGTH} characters.`);
    if (password !== confirm) return setError("The two passwords do not match.");
    setSaving(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (updateError) return setError(updateError.message);
    navigate("/", { replace: true });
  };

  return (
    <AuthLayout icon={KeyRound} title="Choose your password" subtitle="Set the password you'll use to sign in to the admin portal" hideBackLink>
      {session === undefined ? (
        <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : !session ? (
        <div className="space-y-4 text-sm text-center">
          <p className="text-destructive">{error || "This link has expired or has already been used."}</p>
          <p className="text-muted-foreground">Ask the person who invited you to send a new invitation.</p>
          <Link to="/login" className="inline-block underline">Go to sign in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-xs text-muted-foreground">Signed in as <span className="font-medium text-foreground">{session.user?.email}</span></p>
          {error && <div className="p-3 rounded-lg bg-destructive/10 text-destructive text-sm">{error}</div>}
          {[["password", "New password", password, setPassword], ["confirm", "Repeat password", confirm, setConfirm]].map(([id, label, value, setter]) => (
            <div key={id} className="space-y-2">
              <Label htmlFor={id}>{label}</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
                <Input id={id} type="password" autoComplete="new-password" value={value} onChange={(e) => setter(e.target.value)} className="pl-10 h-12" required />
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">At least {MIN_LENGTH} characters. A short sentence is easier to remember and harder to guess.</p>
          <Button type="submit" className="w-full h-12" disabled={saving}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save password and continue"}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
