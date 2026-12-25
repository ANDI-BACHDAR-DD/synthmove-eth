import Link from "next/link";
import { AuthCard } from "@/components/auth-card";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <AuthCard title="This page does not exist">
      <p className="text-muted">The address may be old or mistyped.</p>
      <Button asChild><Link href="/">Go to the front page</Link></Button>
    </AuthCard>
  );
}
