import type { ConversationState } from "../contracts/conversation-state";

export type CommentReaction = "like" | "dislike";
export type CommentReactions = Record<string, CommentReaction>;
export const MAX_LIKED_COMMENTS = 2;

export function resolveCommentFeedback(state: ConversationState, value: unknown) {
  const reactions = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const liked: Array<{ messageId: string; text: string }> = [];
  const rejected = new Set<string>();
  const latest = new Map<string, string>();
  for (const message of state.messages) {
    if (!["musician", "guide"].includes(message.role) || !state.selectedMusicianIds.includes(message.speakerId)) continue;
    const reaction = Object.hasOwn(reactions, message.id) ? reactions[message.id] : undefined;
    if (reaction === "dislike") {
      rejected.add(message.id);
      continue;
    }
    if (reaction === "like" && liked.length < MAX_LIKED_COMMENTS) {
      liked.push({ messageId: message.id, text: message.content });
    }
    latest.set(message.speakerId, message.content);
  }
  return { liked, rejected, latest };
}

export type CommentInfluence = {
  messageId: string;
  detail: string | null;
};

export type Contribution = CommentInfluence & {
  status: "applied" | "declined" | "invalid" | "blocked" | "base-fallback" | "rewritten";
  errors?: string[];
};

// Attribution is metadata on the sentence itself, never a second copy of its text.
export function splitPromptParts(value: unknown) {
  const scene: string[] = [];
  const accents: Array<{ messageId: string; detail: unknown }> = [];
  if (Array.isArray(value)) {
    for (const part of value) {
      if (part?.messageId === null && typeof part.text === "string") {
        scene.push(part.text.trim());
      } else if (typeof part?.messageId === "string") {
        accents.push({ messageId: part.messageId, detail: part.text });
      }
    }
  }
  return { finalPrompt: scene.join(" ").trim(), commentInfluence: accents };
}

// The director writes each detail once. Only the composer owns insertion and attribution.
export function composeCommentInfluence(
  base: string,
  liked: ReadonlyArray<{ messageId: string }>,
  value: unknown,
  validate: (candidate: string) => string[],
) {
  let prompt = base;
  const contributions = liked.map(({ messageId }): Contribution => {
    const matches = Array.isArray(value) ? value.filter(item => item?.messageId === messageId) : [];
    const raw = matches.length === 1 ? matches[0].detail : undefined;
    if (raw === null) return { messageId, detail: null, status: "declined" };
    if (typeof raw !== "string" || !raw.trim() || raw.length > 240) {
      return { messageId, detail: null, status: "invalid" };
    }
    const detail = raw.trim();
    const candidate = [prompt, detail].map(sentence =>
      /[.!?]$/.test(sentence) ? sentence : sentence + "."
    ).join(" ");
    const errors = validate(candidate);
    if (errors.length) return { messageId, detail: null, status: "blocked", errors };
    prompt = candidate;
    return { messageId, detail, status: "applied" };
  });
  return { prompt, contributions };
}

export function deliveredContribution(item: Contribution, sentPrompt: string): Contribution {
  // A provider safety rewrite may remove a previously compiled contribution.
  if (item.detail && !sentPrompt.includes(item.detail)) {
    return { messageId: item.messageId, detail: null, status: "rewritten" };
  }
  return item;
}
