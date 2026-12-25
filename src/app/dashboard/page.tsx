import type { Metadata } from "next";
import { AuthCard } from "@/components/auth-card";
import { DemoButton } from "@/components/auth-forms";
import { CommandView } from "@/components/twin/command-view";
import { requireMember } from "@/lib/auth";
import { CITY_NAMES, cityOf, SLUGS } from "@/lib/city";
import { loadTwin } from "@/lib/twin";

type Props = { searchParams: Promise<{ city?: string }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return { title: `${CITY_NAMES[cityOf((await searchParams).city)]} digital twin` };
}

export default async function DashboardPage({ searchParams }: Props) {
  const city = cityOf((await searchParams).city);
  const { user, profile } = await requireMember(`/dashboard?city=${SLUGS[city]}`);
  const twin = await loadTwin(user, city);
  if (!twin) {
    return (
      <AuthCard title="The twin is still empty">
        <p className="text-muted">Both cities are put into the database the first time someone opens the demo. That takes a few seconds.</p>
        <DemoButton />
      </AuthCard>
    );
  }
  return <CommandView key={city} twin={twin} person={{ name: profile.fullName, isDemo: user.isDemo }} />;
}
