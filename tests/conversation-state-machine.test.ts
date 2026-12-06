import assert from "node:assert/strict";
import test from "node:test";
import {
  applyHostInvitation,
  continueReflectiveListening,
  createConversationState,
  recordMusicianMessage,
  recordFinalAmendment,
  recordReflectiveComment,
  recordUserMessage,
  requestGeneration,
  scheduleMusicianTurn,
  startUserFirstConversation,
} from "../lib/conversation/index.ts";
import { runFacilitatorAgent, buildHostPrompt } from "../lib/agents/facilitator/index.ts";

function multi() {
  return startUserFirstConversation(createConversationState({
    sessionId: "session-host",
    musicProfileId: "profile-host",
    selectedMusicianIds: ["boya", "beethoven", "abing", "armstrong"],
    turnPolicy: { maxUserRounds: 2, userMayInterrupt: false, userMayGenerateEarly: true },
  }));
}

test("multi-agent requires a user-musician-user-musician exchange before generation", () => {
  let state = recordUserMessage(multi(), "史诗感，一名骑士站在城堡前，巨龙盘踞在城堡之上。");
  state = scheduleMusicianTurn(state, {
    speakerIds: state.selectedMusicianIds,
    stageSubtitle: "听听他们如何理解骑士和巨龙。",
    userInvitation: "伯牙看到坚守，贝多芬听到冲突。你想保留哪个，还是不同意？",
    speakerFocus: { boya: "坚守", beethoven: "冲突", abing: "沉静", armstrong: "节奏" },
  });
  for (const id of ["boya", "beethoven", "abing", "armstrong"]) {
    state = recordMusicianMessage(state, { speakerId: id, content: `${id} 对骑士的独特听法。` });
  }
  assert.equal(state.status, "awaiting-user");
  assert.throws(() => requestGeneration(state), /musician responses/);
  state = applyHostInvitation(state, "你听见了不同的理解，哪一种与你的画面更接近？");
  assert.match(state.messages.at(-1)!.content, /哪一种/);
  state = recordUserMessage(state, "我接受坚守，但不想要冲突，巨龙更像遥远的威胁。");
  state = scheduleMusicianTurn(state, {
    speakerIds: ["boya", "beethoven"],
    stageSubtitle: "沿着你对冲突的修正继续听。",
    userInvitation: "听完后检查画面，决定是否生成。",
  });
  state = recordMusicianMessage(state, { speakerId: "boya", content: "保留坚守。" });
  state = recordMusicianMessage(state, { speakerId: "beethoven", content: "撤回直接冲突。" });
  assert.equal(state.status, "ready-to-generate");
  assert.doesNotThrow(() => requestGeneration(state));
  assert.throws(() => recordUserMessage(state, "第三轮"), /optional supplement/);
  state = recordFinalAmendment(state, "我想让城堡边缘更加模糊。");
  assert.equal(state.status, "ready-to-generate");
  assert.doesNotThrow(() => requestGeneration(state));
  assert.throws(() => recordFinalAmendment(state, "再补充"), /already submitted/);
});

test("host model sees real conversation and assigns distinct musician focuses", async () => {
  const state = recordUserMessage(multi(), "一名骑士和远处的巨龙让我想到史诗感。");
  const input = {
    state,
    visualBrief: null,
    musicContext: "有力的重音和低沉音色",
    musicianIdentities: { boya: "古琴", beethoven: "交响", abing: "二胡", armstrong: "爵士" },
  };
  assert.match(buildHostPrompt(input, "after_user"), /史诗感/);
  const decision = await runFacilitatorAgent(input, "after_user", async () => ({
    model: "test-host",
    content: JSON.stringify({
      speakerIds: state.selectedMusicianIds,
      speakerFocus: { boya: "骑士的静", beethoven: "巨龙的张力", abing: "远处的孤独", armstrong: "重音后的停顿" },
      stageSubtitle: "骑士站着不动，巨龙却在咆哮，我们从两种力开始听。",
      userInvitation: "他们听出了不同的力量，你更认同哪一种？",
    }),
  }));
  assert.equal(decision.source, "model");
  assert.notEqual(decision.speakerFocus?.boya, decision.speakerFocus?.beethoven);
});

test("host rejects a model that skips musicians or injects another speaker", async () => {
  const state = recordUserMessage(multi(), "一座城堡和骑士。");
  const input = { state, visualBrief: null, musicContext: "低音", musicianIdentities: {} };
  await assert.rejects(() => runFacilitatorAgent(input, "after_user", async () => ({
    model: "test-host",
    content: JSON.stringify({ speakerIds: ["lennon"], speakerFocus: { lennon: "城堡" }, stageSubtitle: "听一听。", userInvitation: "你怎么看？" }),
  })), /did not match/);
});

test("single-agent reflective flow is unchanged", () => {
  let state = startUserFirstConversation(createConversationState({
    sessionId: "session-single", musicProfileId: "profile-single",
    selectedMusicianIds: ["boya"], condition: "single_agent", guideId: "co_creation_guide",
  }));
  state = recordReflectiveComment(state, { speakerId: "boya", content: "安静的山谷。" });
  state = recordUserMessage(state, "山谷中的微光。");
  state = continueReflectiveListening(state, undefined, true);
  assert.equal(state.status, "ready-to-generate");
  assert.doesNotThrow(() => requestGeneration(state));
});
