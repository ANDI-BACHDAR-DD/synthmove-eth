import { z } from "zod";
import { currentUser } from "@/lib/auth";
import { log } from "@/lib/log";
import { agentsOf } from "@/lib/runs";

/** The people of a run, for the map. Fetched after the page, because they are ten times the size of everything else on it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const problem = (status: number, message: string) => Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
  const { id } = await params;
  const user = await currentUser();
  if (!user) return problem(401, "Log in to see this population.");
  if (!z.uuid().safeParse(id).success) return problem(404, "This population does not exist.");
  try {
    const agents = await agentsOf(user, id);
    if (!agents) return problem(404, "This population does not exist, or it belongs to someone else.");
    return Response.json(agents, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (error) {
    log("error", "runs.trajectories_failed", { error, run: id });
    return problem(500, "The population could not be loaded.");
  }
}
