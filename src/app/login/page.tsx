import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/auth-card";
import { DemoButton, GoogleButton, LoginForm } from "@/components/auth-forms";
import { FormMessage } from "@/components/ui/field";
import { safeNext } from "@/lib/safe-next";

export const metadata: Metadata = { title: "Log in" };

const MESSAGES: Record<string, string> = {
  demo: "The demo could not be opened. Try again in a minute.",
  busy: "The demo was opened too often from your network. Try again in an hour, or create an account.",
  google: "Google sign-in did not start. Use email and password instead.",
  link: "This link is no longer valid. Log in, or sign up again to get a new one.",
  account: "Your profile could not be loaded. Log in again.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <AuthCard title="Log in">
      <FormMessage>{error && MESSAGES[error]}</FormMessage>
      <div className="space-y-2">
        <DemoButton className="w-full" />
        <p className="text-sm text-muted">No account needed. You get both cities with their sample populations.</p>
      </div>
      <hr />
      <LoginForm next={safeNext(next)} />
      <GoogleButton next={safeNext(next)} />
      <p className="text-sm text-muted">New here? <Link href="/signup" className="text-ink underline underline-offset-4">Create an account</Link></p>
    </AuthCard>
  );
}
