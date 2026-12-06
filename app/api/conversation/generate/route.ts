import type { NextRequest } from "next/server";
import { parseConversationState, requestGeneration } from "@/lib/conversation";
import { insertConversationSnapshot } from "@/lib/db/research-data";
import { isNonPersistentAcceptanceRequest } from "@/lib/acceptance-request";

export async function POST(request: NextRequest) {
  try {
    const skipPersistence = isNonPersistentAcceptanceRequest(request);
    const body = await request.json() as Record<string, unknown>;
    const state = parseConversationState(body.conversationState);
    const nextState = requestGeneration(state);
    if (!skipPersistence) {
      await insertConversationSnapshot(nextState, "generation-requested");
    }
    return Response.json({ state: nextState });
  } catch (error) {
    return Response.json(
      { error: "Conversation cannot enter generation", detail: String(error) },
      { status: 400 }
    );
  }
}
