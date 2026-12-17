import assert from "node:assert/strict";
import test from "node:test";
import {
  hasAllSelectedMusicianComments,
  isGenerationActionBlocked,
} from "../lib/conversation/generation-guard.ts";
import { assertCoCreationGenerationReady } from "../lib/conversation/generation-readiness.ts";
import {
  createConversationState,
  recordMusicianMessage,
  applyHostInvitation,
  recordUserMessage,
  scheduleMusicianTurn,
  startUserFirstConversation,
} from "../lib/conversation/state-machine.ts";
import {
  calculateVisualBriefReadiness,
  createEmptyVisualBrief,
} from "../lib/visual-brief/state.ts";

const idleActivity = {
  generating: false,
  submittingUserNote: false,
  hasPendingUserMessage: false,
  loadingCount: 0,
  streamingCount: 0,
};

test("generation remains available when the conversation is idle", () => {
  assert.equal(isGenerationActionBlocked(idleActivity), false);
});

test("generation is blocked while the latest conversation state is still changing", () => {
  for (const activity of [
    { ...idleActivity, submittingUserNote: true },
    { ...idleActivity, hasPendingUserMessage: true },
    { ...idleActivity, loadingCount: 1 },
    { ...idleActivity, streamingCount: 1 },
    { ...idleActivity, generating: true },
  ]) {
    assert.equal(isGenerationActionBlocked(activity), true);
  }
});

test("reflective generation requires a non-empty comment from every selected musician", () => {
  assert.equal(
    hasAllSelectedMusicianComments(["boya", "beethoven"], {
      boya: "A complete response",
      beethoven: "  ",
    }),
    false
  );
  assert.equal(
    hasAllSelectedMusicianComments(["boya", "beethoven"], {
      boya: "A complete response",
      beethoven: "Another complete response",
    }),
    true
  );
  assert.equal(hasAllSelectedMusicianComments([], {}), false);
});

test("multi-agent generation depends on completed interaction, not filling internal metadata fields", () => {
  let state = startUserFirstConversation(createConversationState({
    trialId: "trial-generation-boundary",
    sessionId: "session-generation-boundary",
    musicProfileId: "profile-generation-boundary",
    selectedMusicianIds: ["boya"],
    condition: "multi_agent",
    turnPolicy: {
      maxUserRounds: 4,
      maxMusiciansPerResponse: 4,
      maxConsecutiveMusicianMessages: 4,
      userMayGenerateEarly: true,
      userMayInterrupt: false,
    },
  }));
  state = recordUserMessage(state, "海面下有一座向深处延伸的冰山。");
  state = scheduleMusicianTurn(state, {
    speakerIds: ["boya"],
    stageSubtitle: "听听回应。",
    userInvitation: "再补充一点。",
  });
  state = recordMusicianMessage(state, { speakerId: "boya", content: "空间可以向深处展开。" });
  state = applyHostInvitation(state, "你怎么看？", {action:"ask_user",decisionSummary:"提问",unresolvedIntentIds:[]});
  state = recordUserMessage(state, "它让我想到压住却仍在扩张的力量。") as typeof state;
  state = scheduleMusicianTurn({ ...state, phase: "convergence" }, {
    speakerIds: ["boya"],
    stageSubtitle: "收束画面。",
    userInvitation: "检查共同画面。",
  });
  state = recordMusicianMessage(state, { speakerId: "boya", content: "用一线冷光收束这股力量。" });

  state = applyHostInvitation(state, "可以生成。", {action:"offer_generation",decisionSummary:"收束",unresolvedIntentIds:[]});
  const incomplete = createEmptyVisualBrief({
    conversationId: state.id,
    musicProfileId: state.musicProfileId,
  });
  assert.doesNotThrow(() =>
    assertCoCreationGenerationReady({ conversationState: state, visualBrief: incomplete })
  );

  const fields = {
    ...incomplete.fields,
    subject: { value: "海面下的巨大冰山", status: "confirmed" as const, sources: [] },
    space: { value: "向深处延伸", status: "confirmed" as const, sources: [] },
    palette: { value: ["深蓝", "冷白"], status: "confirmed" as const, sources: [] },
    personalMeaning: { value: "被压住却仍在扩张的力量", status: "confirmed" as const, sources: [] },
  };
  const ready = {
    ...incomplete,
    status: "ready" as const,
    fields,
    readiness: calculateVisualBriefReadiness(fields),
  };
  assert.doesNotThrow(() =>
    assertCoCreationGenerationReady({ conversationState: state, visualBrief: ready })
  );
});

test("multi-agent generation remains available after one optional supplement with incomplete metadata", () => {
  const incomplete = createEmptyVisualBrief({
    conversationId: "bounded-conversation",
    musicProfileId: "bounded-profile",
  });
  let state = startUserFirstConversation(createConversationState({
    trialId: "bounded-trial",
    sessionId: "bounded-session",
    musicProfileId: "bounded-profile",
    selectedMusicianIds: ["boya"],
    condition: "multi_agent",
    turnPolicy: {
      maxUserRounds: 2,
      maxMusiciansPerResponse: 4,
      maxConsecutiveMusicianMessages: 4,
      userMayGenerateEarly: true,
      userMayInterrupt: false,
    },
  }));
  for (let round = 1; round <= 2; round += 1) {
    state = recordUserMessage(state, `第 ${round} 次有效画面表达。`);
    state = { ...state, phase: "convergence" };
    state = scheduleMusicianTurn(state, {
      speakerIds: ["boya"],
      stageSubtitle: round === 2 ? "回应补充并收束。" : "回应初始画面。",
      userInvitation: round === 2 ? "可以直接生成。" : "可以补充，也可以直接生成。",
    });
    state = recordMusicianMessage(state, {
      speakerId: "boya",
      content: `第 ${round} 次回应。`,
    });
    state = applyHostInvitation(state, "继续", {action:round===1?"ask_user":"offer_generation",decisionSummary:"test",unresolvedIntentIds:[]});
  }

  assert.equal(state.status, "ready-to-generate");
  assert.doesNotThrow(() =>
    assertCoCreationGenerationReady({ conversationState: state, visualBrief: incomplete })
  );
});
