import type { NextRequest } from "next/server";
import { getCharacterById } from "@/lib/characters";
import { runFacilitatorAgent } from "@/lib/agents/facilitator";
import { getMusicianAgentProfile } from "@/lib/agents/musicians";
import { runVisualScribeAgent } from "@/lib/agents/visual-scribe";
import {
  continueReflectiveListening,
  createReflectivePlan,
  parseConversationState,
  recordFinalAmendment,
  recordUserMessage,
  scheduleMusicianTurn,
  applyHostInvitation,
} from "@/lib/conversation";
import { insertConversationSnapshot, insertVisualBriefVersion } from "@/lib/db/research-data";
import { formatMusicContext } from "@/lib/prompts/system";
import { parseVisualBrief } from "@/lib/visual-brief";
import { isMeaningfulUserInput } from "@/lib/conversation/user-input";
import { isNonPersistentAcceptanceRequest } from "@/lib/acceptance-request";

export async function POST(request: NextRequest) {
  try {
    const skipPersistence = isNonPersistentAcceptanceRequest(request);
    const body = await request.json() as Record<string, unknown>;
    const state = parseConversationState(body.conversationState);
    const content = typeof body.content === "string" ? body.content.trim().slice(0, 1000) : "";
    if (!content) {
      return Response.json({ error: "User message is required" }, { status: 400 });
    }
    if (!isMeaningfulUserInput(content)) {
      return Response.json({ error: "Please add a little of your own image before sending" }, { status: 400 });
    }
    if (state.condition === "multi_agent" && state.selectedMusicianIds.some((id) => !getCharacterById(id))) {
      return Response.json({ error: "Conversation contains an unknown musician" }, { status: 400 });
    }

    const afterUser = state.condition === "multi_agent" && state.status === "ready-to-generate"
      ? recordFinalAmendment(state, content)
      : recordUserMessage(state, content);
    const previousBrief = parseVisualBrief(body.visualBrief);
    const visualBriefResult = await runVisualScribeAgent({
      conversationState: afterUser,
      previousBrief,
      musicContext: formatMusicContext(body.musicAnalysis || {}),
    });
    const stateWithBrief = {
      ...afterUser,
      visualBriefRef: {
        id: visualBriefResult.brief.id,
        version: visualBriefResult.brief.version,
      },
    };
    const saveBrief = async () => {
      await insertVisualBriefVersion({
        trialId: state.trialId,
        sessionId: state.sessionId,
        brief: visualBriefResult.brief,
        meta: {
          model: visualBriefResult.model,
          attempts: visualBriefResult.attempts,
          profileVersion: visualBriefResult.profileVersion,
          fallback: visualBriefResult.fallback,
          validationErrors: visualBriefResult.validationErrors,
        },
      });
    };
    if (afterUser.status === "ready-to-generate") {
      if (!skipPersistence) {
        await saveBrief();
        await insertConversationSnapshot(stateWithBrief, "user-message-ready");
      }
      return Response.json({
        state: stateWithBrief,
        facilitatorPlan: null,
        visualBrief: visualBriefResult.brief,
      });
    }

    if (state.condition === "single_agent") {
      const nextState = continueReflectiveListening(
        stateWithBrief,
        undefined,
        visualBriefResult.brief.readiness.ready
      );
      const facilitatorPlan = createReflectivePlan(nextState, visualBriefResult.brief);
      if (!skipPersistence) {
        await saveBrief();
        await insertConversationSnapshot(nextState, "user-message-scheduled");
      }
      return Response.json({
        state: nextState,
        facilitatorPlan,
        visualBrief: visualBriefResult.brief,
      });
    }

    const plan = await runFacilitatorAgent({
      state: stateWithBrief,
      visualBrief: visualBriefResult.brief,
      musicContext: formatMusicContext(body.musicAnalysis || {}),
      musicianIdentities: Object.fromEntries(state.selectedMusicianIds.map((id) => [id, getMusicianAgentProfile(id)?.identityContext || id])),
    }, "after_user");
    const nextState = plan.decision?.action === "offer_generation"
      ? applyHostInvitation(stateWithBrief, plan.userInvitation, plan.decision)
      : scheduleMusicianTurn(stateWithBrief, plan);
    if (!skipPersistence) {
      await saveBrief();
      await insertConversationSnapshot(nextState, "user-message-scheduled");
    }
    return Response.json({
      state: nextState,
      facilitatorPlan: plan,
      visualBrief: visualBriefResult.brief,
    });
  } catch (error) {
    console.error("Conversation response API error:", error);
    return Response.json(
      { error: "Conversation response failed", detail: String(error) },
      { status: 400 }
    );
  }
}
