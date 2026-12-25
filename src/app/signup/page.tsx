import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/auth-card";
import { GoogleButton, SignupForm } from "@/components/auth-forms";

export const metadata: Metadata = { title: "Create an account" };

export default function SignupPage() {
  return (
    <AuthCard title="Create an account">
      <SignupForm />
      <GoogleButton />
      <p className="text-sm text-muted">Already have one? <Link prefetch={false} href="/login" className="text-ink underline underline-offset-4">Log in</Link></p>
    </AuthCard>
  );
}
