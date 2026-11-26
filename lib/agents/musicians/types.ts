export const MUSICIAN_PROFILE_VERSION = "2.3.0" as const;

export interface ListeningLens {
  name: string;
  attendsTo: string;
  interpretiveQuestion: string;
}

export interface IndependentListeningProfile {
  evidencePriority: string[];
  reasoningPath: string[];
  visualTranslation: string;
  userRelation: string;
  responseShape: string;
  identityMarkers: string[];
  forbiddenShortcuts: string[];
}

export interface MusicianAgentProfile {
  id: string;
  displayName: string;
  identityContext: string;
  listeningLenses: ListeningLens[];
  interpretiveTensions: string[];
  visualSensibilities: string[];
  conversationalStyle: {
    tone: string;
    cadence: string;
    invitation: string;
  };
  independentListening: IndependentListeningProfile;
  avoidPatterns: string[];
  temperature: number;
}

export interface MusicianAgentInput {
  profile: MusicianAgentProfile;
  musicContext: string;
  userNote?: string;
}

export interface MusicianConversationInput extends MusicianAgentInput {
  conversationState: import("../../contracts/conversation-state.ts").ConversationState;
  musicianNames: Record<string, string>;
}

export interface MusicianAgentResult {
  comment: string;
  model: string;
  profileVersion: typeof MUSICIAN_PROFILE_VERSION;
  attempts: number;
  focusLens: string;
  validation: {
    passed: boolean;
    reasons: string[];
  };
  usage?: {
    inputTokens: number;
    outputTokens: number;
  };
}
