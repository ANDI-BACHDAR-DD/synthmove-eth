"use client";

import { AuthCard } from "@/components/auth-card";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <AuthCard title="This page could not be loaded">
      <p className="text-muted">The server or the database did not answer. Your data is unchanged.</p>
      <Button onClick={reset}>Try again</Button>
    </AuthCard>
  );
}
