import assert from "node:assert/strict";
import test from "node:test";
import { resolveCommentFeedback, composeCommentInfluence, deliveredContribution, splitPromptParts } from "../lib/conversation/comment-feedback.ts";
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

test("knight: the rendered accent and its attribution come from a single value", () => {
  const base = "A knight stands before a castle.";
  for (const first of ["a", "A"]) {
    const detail = first + " faint amber side archway glows behind the main gate";
    const entry = { messageId: "early", detail };
    const parts = splitPromptParts([
      {messageId:null, text:base},
      {messageId:"early", text:detail},
      {messageId:"unknown", text:"A second castle."},
    ]);
    const {prompt, contributions} = composeCommentInfluence(parts.finalPrompt, [entry], parts.commentInfluence, () => []);
    assert.equal(prompt, base + " " + detail + ".");
    assert.deepEqual(deliveredContribution(contributions[0], prompt), {...entry, status: "applied"});
    assert.deepEqual(deliveredContribution(contributions[0], base), {messageId: "early", detail: null, status: "rewritten"});
  }
});

test("optional feedback cannot invalidate the scene or a different liked message", () => {
  const base = "A quiet bridge.";
  const liked = [{messageId:"early"}, {messageId:"bach"}];
  const invalid = {messageId:"early", detail:"A forbidden portrait."};
  const good = {messageId:"bach", detail:"A long shadow falls."};
  for (const [items, status] of [
    [[], "invalid"], [[invalid,invalid], "invalid"], [[invalid], "blocked"],
    [[{messageId:"early",detail:null}], "declined"], [[{messageId:"early",detail:42}], "invalid"],
  ] as const) {
    const result = composeCommentInfluence(base, liked, [good, ...items], candidate =>
      candidate.includes("portrait") ? ["unauthorized human"] : []);
    assert.equal(result.prompt, base + " " + good.detail);
    assert.deepEqual(result.contributions.map(item => item.status), [status, "applied"]);
  }
  assert.equal(composeCommentInfluence(base, liked, null, () => []).prompt, base);
  assert.deepEqual(composeCommentInfluence(base, [], [good], () => []), {prompt:base, contributions:[]});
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
  assert.match(buildPromptDirectorInstruction(liked), /array of sentences/);
  const baseline = buildPromptDirectorInput([], [], {}, "A quiet bridge.", {}, { ...coCreation, likedComments }, "direct_baseline");
  assert.deepEqual(baseline, buildPromptDirectorInput([], [], {}, "", {}, undefined, "direct_baseline"));
  assert.doesNotMatch(buildPromptDirectorInstruction(baseline), /Comment preferences:/);
});
