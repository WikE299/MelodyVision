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

export function validateCommentInfluence(
  liked: ReadonlyArray<{ messageId: string }>,
  value: unknown,
  finalPrompt: string,
): boolean {
  return Array.isArray(value) && value.length === liked.length && liked.every(({ messageId }) => {
    const matches = value.filter((item) => item?.messageId === messageId);
    if (matches.length !== 1) return false;
    const { detail } = matches[0];
    return detail === null || (
      typeof detail === "string" && detail.length >= 12 && detail.length <= 240 &&
      detail === detail.trim() && finalPrompt.includes(detail)
    );
  });
}
