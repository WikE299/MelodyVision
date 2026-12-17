import { createEmptyVisualBrief } from "../lib/visual-brief/state.ts";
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

test("multi-agent waits for host handoff before generation", () => {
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
  assert.equal(state.status, "updating-brief");
  assert.throws(() => requestGeneration(state), /musician responses/);
  state = applyHostInvitation(state, "你听见了不同的理解，哪一种与你的画面更接近？", { action: "ask_user", decisionSummary: "确认意图", unresolvedIntentIds: [] });
  assert.match(state.messages.at(-1)!.content, /哪一种/);
  state = recordUserMessage(state, "我接受坚守，但不想要冲突，巨龙更像遥远的威胁。");
  state = scheduleMusicianTurn(state, {
    speakerIds: ["boya", "beethoven"],
    stageSubtitle: "沿着你对冲突的修正继续听。",
    userInvitation: "听完后检查画面，决定是否生成。",
  });
  state = recordMusicianMessage(state, { speakerId: "boya", content: "保留坚守。" });
  state = recordMusicianMessage(state, { speakerId: "beethoven", content: "撤回直接冲突。" });
  state = applyHostInvitation(state, "可以生成。", {action:"offer_generation",decisionSummary:"已确认",unresolvedIntentIds:[]});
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
      action:"invite_musicians",decisionSummary:"初次回应",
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

test("host may offer generation after one complete round or ask beyond two, never generate autonomously", async () => {
  const base = multi();
  let state = { ...base, turnPolicy: { ...base.turnPolicy, maxUserRounds: 4 } };
  for (let round=1;round<=4;round++) {
    state = recordUserMessage(state, ["史诗感，骑士在城堡前", "承受阻力，还是稳稳撑住时间？", "也许两种都有", "保留未知"][round-1]);
    state = scheduleMusicianTurn(state, {speakerIds:round===1 ? state.selectedMusicianIds : ["boya"],stageSubtitle:"听听",userInvitation:""});
    for (const id of state.queuedSpeakerIds) state = recordMusicianMessage(state,{speakerId:id,content:"听见一种坚持。"});
    assert.equal(state.status, "updating-brief");
    assert.throws(()=>requestGeneration(state));
    const offer = applyHostInvitation(state,"可以检查画面。",{action:"offer_generation",decisionSummary:"用户可决定",unresolvedIntentIds:[]});
    assert.doesNotThrow(()=>requestGeneration(offer));
    const ask = () => applyHostInvitation(state,"追问"+round,{action:"ask_user",decisionSummary:"仍有歧义",unresolvedIntentIds:[]});
    if (round === 4) {
      assert.throws(ask);
      assert.equal(offer.facilitator.askedQuestions.length,3);
      assert.doesNotThrow(()=>requestGeneration(recordFinalAmendment(offer,"不画火焰")));
    } else {
      state=ask();
      assert.equal(state.status,"awaiting-user");
      assert.throws(()=>requestGeneration(state));
    }
  }
});

test("unresolved knight question blocks premature closure and is passed to the host repair", async () => {
  const state = multi();
  const brief = createEmptyVisualBrief({conversationId:state.id, musicProfileId:state.musicProfileId});
  const quote = "承受阻力，还是稳稳撑住时间？";
  brief.intent = {
    evidence:[{sourceId:"reply",kind:"question",quote,fields:[]}],
    unresolvedQuestionIds:["reply"],
  };
  let calls = 0;
  const plan = await runFacilitatorAgent({
    state:{...state, completedUserRounds:2, turnPolicy:{...state.turnPolicy,maxUserRounds:4}},
    visualBrief:brief, musicContext:"低音", musicianIdentities:{},
  },"after_musicians",async request=>{
    assert.ok(request.systemPrompt.includes(quote));
    calls++;
    if (calls===2) assert.match(request.userMessage,/Unresolved user question/);
    return {model:"host-fixture", content:JSON.stringify({
      action:calls===1?"offer_generation":"ask_user",
      speakerIds:[], userInvitation:calls===1?"已经确定":"听过这两种理解，你想留下什么？",
      decisionSummary:"骑士的姿态尚未决定",
    })};
  });
  assert.equal(plan.decision?.action,"ask_user");
  assert.deepEqual(plan.decision?.unresolvedIntentIds,["reply"]);
  assert.equal(plan.decision?.attempts,2);
});
