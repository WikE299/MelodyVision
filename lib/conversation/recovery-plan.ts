import {
  createRecoveryFacilitatorPlan as createRecoveryTurnPlan,
  getEligibleSpeakerIds,
} from "../agents/facilitator/runner.ts";
import {
  FACILITATOR_PROFILE_VERSION,
  type FacilitatorPlan,
} from "../agents/facilitator/types.ts";
import type { ConversationState } from "../contracts/conversation-state.ts";
import type { VisualBrief } from "../contracts/visual-brief.ts";
import { createReflectivePlan } from "./reflective-plan.ts";

export function createRecoveryFacilitatorPlan(
  state: ConversationState,
  visualBrief: VisualBrief | null
): FacilitatorPlan {
  if (state.condition === "single_agent") {
    return createReflectivePlan(state, visualBrief);
  }

  if (
    state.turnOwner === "system" &&
    state.status === "idle" &&
    getEligibleSpeakerIds(state).length > 0
  ) {
    return createRecoveryTurnPlan({
      state,
    });
  }

  const ready = state.phase === "ready" || state.status === "ready-to-generate";
  const latestHostMessage = [...state.messages]
    .reverse()
    .find((message) => message.role === "facilitator");
  return {
    speakerIds: [...state.queuedSpeakerIds],
    stageSubtitle: state.queuedSpeakerIds.length > 0
      ? "继续听完这一轮回应，随后再由你决定画面。"
      : ready
        ? "画面线索已经聚拢，可以进入生成。"
        : "沿着刚才的画面继续，不需要重新开始。",
    userInvitation: state.turnOwner === "user" && latestHostMessage
      ? latestHostMessage.content
      : ready
        ? "这些线索已经可以形成画面。"
        : "继续听完这一轮，再说说你想保留或改变什么。",
    speakerFocus: state.facilitator.speakerFocus,
    source: "recovery",
    profileVersion: FACILITATOR_PROFILE_VERSION,
  };
}
