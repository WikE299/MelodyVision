import type { HostDecision, ConversationState } from "../../contracts/conversation-state.ts";
import type { VisualBrief } from "../../contracts/visual-brief.ts";

export const FACILITATOR_PROFILE_VERSION = "4.0.0" as const;

export interface FacilitatorInput {
  state: ConversationState;
  visualBrief: VisualBrief | null;
  musicContext: string;
  musicianIdentities: Record<string, string>;
}

export interface FacilitatorPlan {
  decision?: HostDecision;
  speakerIds: string[];
  stageSubtitle: string;
  userInvitation: string;
  speakerFocus?: Record<string, string>;
  source: "model" | "recovery" | "deterministic";
  model?: string;
  profileVersion: typeof FACILITATOR_PROFILE_VERSION;
}
