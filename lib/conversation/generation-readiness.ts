import type { ConversationState, VisualBrief } from "../contracts/index.ts";
import { calculateVisualBriefReadiness } from "../visual-brief/state.ts";
import { requestGeneration } from "./state-machine.ts";

export function assertCoCreationGenerationReady(input: {
  conversationState: ConversationState;
  visualBrief: VisualBrief;
}) {
  if (input.conversationState.condition === "single_agent") {
    const readiness = calculateVisualBriefReadiness(input.visualBrief.fields);
    if (
      (input.visualBrief.status !== "ready" || !readiness.ready) &&
      input.conversationState.status !== "ready-to-generate"
    ) {
      throw new Error("VisualBrief is not ready for generation");
    }
  }

  requestGeneration(input.conversationState);
}
