import { NextResponse } from "next/server";
import { beat, lastChange } from "@/server/presence";
import { TEAM } from "@/server/state";

/** Heartbeat: "I'm here, on this tenant, typing or not". Answers with who else is here. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const who = String(body.who ?? "");
  if (!TEAM.includes(who as (typeof TEAM)[number])) return NextResponse.json({ error: "unknown person" }, { status: 400 });
  const others = beat({
    who,
    tenantId: typeof body.tenantId === "string" ? body.tenantId : null,
    tenantName: typeof body.tenantName === "string" ? body.tenantName : null,
    typing: body.typing === true,
  });
  return NextResponse.json({ others, changed: lastChange() });
}
