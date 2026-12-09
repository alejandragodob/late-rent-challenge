import { NextResponse } from "next/server";
import { beat, lastChange } from "@/server/presence";
import { TEAM } from "@/server/state";

const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/** Heartbeat: "I'm here, on this page and tenant, maybe drafting". Answers with who else is here. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const who = String(body.who ?? "");
  if (!TEAM.includes(who as (typeof TEAM)[number])) return NextResponse.json({ error: "unknown person" }, { status: 400 });
  const { others, lockedBy } = beat({
    who,
    page: str(body.page),
    tenantId: str(body.tenantId),
    tenantName: str(body.tenantName),
    drafting: str(body.drafting),
    draftingName: str(body.draftingName),
    typing: body.typing === true,
  });
  return NextResponse.json({ others, lockedBy, changed: lastChange() });
}
