import assert from "node:assert/strict";
import test from "node:test";
import { resolveCommentFeedback, validateCommentInfluence } from "../lib/conversation/comment-feedback.ts";
import type { ConversationState } from "../lib/contracts/conversation-state.ts";
import { buildPromptDirectorInput, buildPromptDirectorInstruction } from "../lib/prompts/image-gen.ts";
import type { VisualBrief } from "../lib/contracts/visual-brief.ts";

const state = {
  selectedMusicianIds: ["boya", "bach"],
  messages: [
    { id: "user", role: "user", speakerId: "user", content: "A quiet bridge." },
    { id: "early", role: "musician", speakerId: "boya", content: "Two successive ripples." },
    { id: "late", role: "musician", speakerId: "boya", content: "A brilliant flash." },
    { id: "bach", role: "musician", speakerId: "bach", content: "A strong shadow." },
  ],
} as ConversationState;

test("feedback targets the exact message, including an older turn, in either condition", () => {
  for (const condition of ["multi_agent", "single_agent"] as const) {
    const feedback = resolveCommentFeedback({ ...state, condition }, {
      early: "like", late: "dislike", user: "dislike", unknown: "like",
    });
    assert.deepEqual(feedback.liked, [{ messageId: "early", text: "Two successive ripples." }]);
    assert.deepEqual([...feedback.rejected], ["late"]);
    assert.deepEqual([...feedback.latest], [["boya", "Two successive ripples."], ["bach", "A strong shadow."]]);
  }
  assert.equal(resolveCommentFeedback(state, { early: "like", late: "like", bach: "like" }).liked.length, 2);
});

test("influence requires a real prompt clause or an explicit omission", () => {
  const liked = [{ messageId: "early" }];
  const detail = "two thin ripples overlap";
  assert.equal(validateCommentInfluence(liked, [{ messageId: "early", detail }], `In the foreground, ${detail}.`), true);
  assert.equal(validateCommentInfluence(liked, [{ messageId: "early", detail }], "A quiet bridge."), false);
  assert.equal(validateCommentInfluence(liked, [{ messageId: "late", detail: null }], ""), false);
  assert.equal(validateCommentInfluence(liked, [{ messageId: "early", detail: null }], ""), true);
});

test("rejected-only visual evidence is removed while user-authored anchors survive", () => {
  const brief = { fields: {
    subject: { status: "confirmed", value: "A quiet bridge with a brilliant flash", sources: [
      { id: "user-src", sourceId: "user", kind: "user-message" },
      { id: "late-src", sourceId: "late", kind: "musician-message" },
    ] },
    lighting: { status: "suggested", value: "A brilliant flash", sources: [
      { id: "late-src", sourceId: "late", kind: "musician-message" },
    ] },
  } } as VisualBrief;
  const coCreation = { conversationState: state, visualBrief: brief, rejectedCommentIds: new Set(["late"]) };
  const input = buildPromptDirectorInput([], [], {}, "A quiet bridge.", {}, coCreation);
  assert.deepEqual(input.coCreation?.visualBrief.fields.map(({ field, sourceIds }) => ({ field, sourceIds })), [
    { field: "subject", sourceIds: ["user-src"] },
  ]);
  assert.doesNotMatch(JSON.stringify(input.coCreation), /brilliant flash|late-src/);
  const likedComments = [{ messageId: "early", text: "Two successive ripples." }];
  const liked = buildPromptDirectorInput([], [], {}, "A quiet bridge.", {}, { ...coCreation, likedComments });
  assert.deepEqual(liked.likedComments, likedComments);
  assert.equal(liked.userNote, input.userNote);
  assert.deepEqual(liked.coCreation, input.coCreation);
  assert.match(buildPromptDirectorInstruction(liked), /Copy each adopted detail verbatim/);
  const baseline = buildPromptDirectorInput([], [], {}, "A quiet bridge.", {}, { ...coCreation, likedComments }, "direct_baseline");
  assert.deepEqual(baseline, buildPromptDirectorInput([], [], {}, "", {}, undefined, "direct_baseline"));
  assert.doesNotMatch(buildPromptDirectorInstruction(baseline), /Comment preferences:/);
});
