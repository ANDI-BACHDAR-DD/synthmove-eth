"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { log } from "@/lib/log";
import { settingsSchema } from "@/lib/mobility/settings";
import { CITIES } from "@/lib/network/types";
import { rateLimit } from "@/lib/rate-limit";
import { createRun, removeRun } from "@/lib/runs";

const saving = z.object({ city: z.enum(CITIES), name: z.string().trim().min(2, "Give it a name of at least 2 characters.").max(80, "Use at most 80 characters."), settings: settingsSchema });

export type Saved = { id: string; error?: undefined } | { id?: undefined; error: string };

export async function saveRun(input: z.input<typeof saving>): Promise<Saved> {
  const { user } = await requireMember();
  const parsed = saving.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "These settings are not valid." };
  const { city, name, settings } = parsed.data;
  try {
    await rateLimit("save-run", user.session ?? user.id, 40, 3600);
    const id = await createRun(user, city, name, settings);
    revalidatePath("/dashboard");
    return { id };
  } catch (error) {
    if (error instanceof AppError) return { error: error.message };
    log("error", "runs.save_failed", { error });
    return { error: "The population could not be saved. Try again." };
  }
}

export async function deleteRun(id: string): Promise<{ error?: string }> {
  const { user } = await requireMember();
  if (!z.uuid().safeParse(id).success) return { error: "This population does not exist." };
  try {
    const gone = await removeRun(user, id);
    revalidatePath("/dashboard");
    return gone ? {} : { error: "This population was already deleted." };
  } catch (error) {
    log("error", "runs.delete_failed", { error });
    return { error: "The population could not be deleted. Try again." };
  }
}
