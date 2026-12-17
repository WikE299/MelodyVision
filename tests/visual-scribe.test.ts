import assert from "node:assert/strict";
import test from "node:test";

import {
  runVisualScribeAgent,
  validateVisualScribeDraft,
  type VisualScribeDraft,
  type VisualScribeInput,
} from "../lib/agents/visual-scribe/index.ts";
import {
  createConversationState,
  recordMusicianMessage,
  applyHostInvitation,
  recordUserMessage,
  scheduleMusicianTurn,
} from "../lib/conversation/index.ts";
import {
  assessVisualBriefSlots,
  calculateVisualBriefReadiness,
  createEmptyVisualBrief,
  parseVisualBrief,
} from "../lib/visual-brief/index.ts";

function runtime() {
  let id = 0;
  return {
    createId: () => `scribe-id-${++id}`,
    now: () => "2026-07-11T00:00:00.000Z",
  };
}

function scribeFixture() {
  const clock = runtime();
  let state = createConversationState({
    id: "conversation-scribe",
    sessionId: "session-scribe",
    musicProfileId: "music-scribe",
    selectedMusicianIds: ["boya"],
  }, clock);
  state = scheduleMusicianTurn(state, {
    speakerIds: ["boya"],
    stageSubtitle: "先听伯牙。",
    userInvitation: "你看见了什么？",
  }, clock);
  state = recordMusicianMessage(state, {
    speakerId: "boya",
    content: "余音像贴着地面延伸的细线，边缘带着轻微颤动。",
  }, clock);
  state = applyHostInvitation(state, "你怎么看？", {action:"ask_user",decisionSummary:"听取意见",unresolvedIntentIds:[]}, clock);
  state = recordUserMessage(
    state,
    "我看见一条向远方收紧的黑色道路，尽头必须有一道斜光；这让我感到被压住后仍想向前。",
    clock
  );
  const musicianMessage = state.messages.find((message) => message.role === "musician")!;
  const userMessage = state.messages.find((message) => message.role === "user")!;
  return { state, musicianMessage, userMessage };
}

function validDraft(musicianId: string, userId: string): VisualScribeDraft {
  return {
    evidence: [{sourceId:userId,quote:"这让我感到被压住后仍想向前",kind:"feeling",fields:["personalMeaning"]},{sourceId:userId,quote:"一条向远方收紧的黑色道路，尽头必须有一道斜光",kind:"description",fields:["subject","space","palette","lighting","mustInclude"]}],
    fields: {
      subject: { value: "一条向远方收紧的黑色道路", status: "confirmed", sourceIds: [userId] },
      space: { value: "道路通向远方的压缩空间", status: "confirmed", sourceIds: [userId] },
      composition: { value: "道路形成向中心收束的斜向构图", status: "suggested", sourceIds: [userId, musicianId] },
      motion: { value: ["贴地延伸", "向远方收紧"], status: "suggested", sourceIds: [userId, musicianId] },
      materials: { value: ["细线般的纤维边缘"], status: "suggested", sourceIds: [musicianId] },
      palette: { value: ["黑色"], status: "confirmed", sourceIds: [userId] },
      lighting: { value: "尽头的一道斜光", status: "confirmed", sourceIds: [userId] },
      atmosphere: { value: ["克制", "持续颤动"], status: "suggested", sourceIds: [musicianId] },
      personalMeaning: { value: "用户关注受压后仍向前延伸的力量", status: "confirmed", sourceIds: [userId] },
      mustInclude: { value: ["黑色道路", "尽头斜光"], status: "confirmed", sourceIds: [userId] },
      mustAvoid: { value: null, status: "missing", sourceIds: [] },
    },
  };
}

test("visual scribe creates a traceable ready brief from user and musician evidence", async () => {
  const { state, musicianMessage, userMessage } = scribeFixture();
  const draft = validDraft(musicianMessage.id, userMessage.id);
  const result = await runVisualScribeAgent(
    { conversationState: state, musicContext: "动态逐渐增强。" },
    async () => ({ content: JSON.stringify(draft), model: "test-model" })
  );

  assert.equal(result.fallback, false);
  assert.equal(result.attempts, 1);
  assert.equal(result.brief.version, 1);
  assert.equal(result.brief.status, "ready");
  assert.equal(result.brief.readiness.ready, true);
  assert.equal(result.brief.fields.subject.status, "confirmed");
  assert.equal(result.brief.fields.subject.sources[0].kind, "user-message");
  assert.equal(result.brief.fields.materials.sources[0].kind, "musician-message");
});

test("missing array fields returned as empty arrays do not force a full fallback", async () => {
  const { state, musicianMessage, userMessage } = scribeFixture();
  const draft = validDraft(musicianMessage.id, userMessage.id);
  draft.fields.motion = { value: [], status: "missing", sourceIds: [] };
  draft.fields.materials = { value: [], status: "missing", sourceIds: [] };
  const result = await runVisualScribeAgent(
    { conversationState: state, musicContext: "" },
    async () => ({ content: JSON.stringify(draft), model: "test-model" })
  );

  assert.equal(result.fallback, false);
  assert.equal(result.attempts, 1);
  assert.deepEqual(result.brief.fields.motion.value, null);
});

test("visual scribe repairs a paraphrase of an unchanged confirmed field", async () => {
  const { state, musicianMessage, userMessage } = scribeFixture();
  const original = validDraft(musicianMessage.id, userMessage.id);
  const initial = await runVisualScribeAgent(
    { conversationState: state, musicContext: "" },
    async () => ({ content: JSON.stringify(original), model: "test-model" })
  );
  const replay = structuredClone(original);
  for (const key of Object.keys(replay.fields) as Array<keyof VisualScribeDraft["fields"]>) {
    const field = initial.brief.fields[key];
    replay.fields[key] = {
      value: field.value,
      status: field.status,
      sourceIds: field.sources.map((source) => source.kind === "music-analysis" ? "music-profile" : source.sourceId),
    };
  }
  const invalid = structuredClone(replay);
  invalid.fields.subject.value = "一条被重新解释的道路";
  let calls = 0;
  const result = await runVisualScribeAgent(
    { conversationState: state, previousBrief: initial.brief, musicContext: "" },
    async () => ({
      content: JSON.stringify(++calls === 1 ? invalid : replay),
      model: "test-model",
    })
  );

  assert.equal(result.fallback, false);
  assert.equal(result.attempts, 2);
  assert.equal(result.brief.fields.subject.value, replay.fields.subject.value);
});

test("an abstract image can be ready with a non-literal visual focus", () => {
  const fields = createEmptyVisualBrief({
    conversationId: "abstract-conversation",
    musicProfileId: "abstract-music",
  }).fields;
  fields.subject = { value: "一片没有边界的空域", status: "confirmed", sources: [] };
  fields.space = { value: "没有边界的远距离空间", status: "confirmed", sources: [] };
  fields.lighting = { value: "中心冷光逐渐退去", status: "confirmed", sources: [] };
  fields.atmosphere = { value: ["失重", "安静"], status: "confirmed", sources: [] };
  fields.personalMeaning = { value: "希望保留失重与疏离感", status: "confirmed", sources: [] };

  const readiness = calculateVisualBriefReadiness(fields);
  const slots = assessVisualBriefSlots(fields);
  assert.equal(readiness.ready, true);
  assert.equal(readiness.missingFields.includes("motion"), true);
  assert.equal(slots.every((slot) => slot.status === "filled"), true);
});

test("a sparse feeling receives one targeted follow-up instead of false readiness", () => {
  const fields = createEmptyVisualBrief({
    conversationId: "sparse-conversation",
    musicProfileId: "sparse-music",
  }).fields;
  fields.space = { value: "离我很远", status: "confirmed", sources: [] };
  fields.atmosphere = { value: ["悲伤"], status: "confirmed", sources: [] };
  fields.personalMeaning = { value: "这段悲伤离我很近", status: "confirmed", sources: [] };

  const readiness = calculateVisualBriefReadiness(fields);
  const slots = assessVisualBriefSlots(fields);
  assert.equal(readiness.ready, false);
  assert.equal(slots.find((slot) => slot.key === "scene")?.status, "missing");
  assert.equal(slots.find((slot) => slot.key === "sensory")?.status, "missing");
  assert.equal(slots.filter((slot) => slot.status === "filled").length, 2);
  assert.match(readiness.reasons.join(" "), /画面内容、光色与质地/);
});

test("scene constraints cannot substitute for a missing personal meaning", () => {
  const fields = createEmptyVisualBrief({
    conversationId: "iceberg-conversation",
    musicProfileId: "iceberg-music",
  }).fields;
  fields.subject = { value: "深蓝海面下的巨大冰山", status: "confirmed", sources: [] };
  fields.space = { value: "冰山被海面遮蔽在漆黑深水中", status: "confirmed", sources: [] };
  fields.composition = { value: "海面在上，冰山主体位于下方", status: "confirmed", sources: [] };
  fields.materials = { value: ["冰", "海水"], status: "confirmed", sources: [] };
  fields.palette = { value: ["深蓝", "漆黑"], status: "confirmed", sources: [] };
  fields.lighting = { value: "暗沉", status: "suggested", sources: [] };
  fields.atmosphere = { value: ["深邃", "被掩藏"], status: "suggested", sources: [] };
  fields.mustInclude = { value: ["巨大冰山", "深蓝海面"], status: "confirmed", sources: [] };

  const slots = assessVisualBriefSlots(fields);
  assert.equal(slots.find((slot) => slot.key === "scene")?.status, "filled");
  assert.equal(slots.find((slot) => slot.key === "spatial")?.status, "filled");
  assert.equal(slots.find((slot) => slot.key === "sensory")?.status, "filled");
  assert.equal(slots.find((slot) => slot.key === "meaning")?.status, "partial");
  assert.equal(calculateVisualBriefReadiness(fields).ready, false);
});

test("a confirmed atmosphere is sufficient for the core-feeling slot", () => {
  const fields = createEmptyVisualBrief({
    conversationId: "atmosphere-conversation",
    musicProfileId: "atmosphere-music",
  }).fields;
  fields.subject = { value: "一片黑色海面", status: "confirmed", sources: [] };
  fields.space = { value: "远处开阔的海面", status: "confirmed", sources: [] };
  fields.palette = { value: ["黑色", "深蓝"], status: "confirmed", sources: [] };
  fields.atmosphere = { value: ["孤独", "克制"], status: "confirmed", sources: [] };

  const slots = assessVisualBriefSlots(fields);
  assert.equal(slots.find((slot) => slot.key === "meaning")?.status, "filled");
  assert.equal(calculateVisualBriefReadiness(fields).ready, true);
});

test("model outage preserves the prior suggestion and the unclassified user reply", async () => {
  const clock = runtime();
  let state = createConversationState({
    id: "conversation-upgrade",
    sessionId: "session-upgrade",
    musicProfileId: "music-upgrade",
    selectedMusicianIds: ["boya"],
  }, clock);
  state = scheduleMusicianTurn(state, {
    speakerIds: ["boya"],
    stageSubtitle: "先听伯牙。",
    userInvitation: "你看见怎样的空间？",
  }, clock);
  state = recordMusicianMessage(state, {
    speakerId: "boya",
    content: "也许是一片远处的开放空间。",
  }, clock);
  state = applyHostInvitation(state, "你怎么看？", {action:"ask_user",decisionSummary:"听取意见",unresolvedIntentIds:[]}, clock);
  state = recordUserMessage(state, "对，就是远处开阔而空旷的空间。", clock);
  const previous = createEmptyVisualBrief({
    conversationId: state.id,
    musicProfileId: state.musicProfileId,
  });
  previous.fields.space = {
    value: "远处的开放空间",
    status: "suggested",
    sources: [],
  };

  const result = await runVisualScribeAgent(
    { conversationState: state, previousBrief: previous, musicContext: "" },
    async () => { throw new Error("force fallback"); }
  );

  assert.equal(result.fallback, true);
  assert.equal(result.brief.fields.space.status, "suggested");
  assert.match(result.brief.intent!.unclassified![0].quote, /远处开阔/);
});

test("explicit epic feeling survives a valid model draft that omitted it", async () => {
  const clock = runtime();
  let state = createConversationState({
    id: "conversation-epic",
    sessionId: "session-epic",
    musicProfileId: "music-epic",
    selectedMusicianIds: ["boya"],
  }, clock);
  state = scheduleMusicianTurn(state, {
    speakerIds: ["boya"],
    stageSubtitle: "先听伯牙。",
    userInvitation: "这幅画留下什么感受？",
  }, clock);
  state = recordMusicianMessage(state, {
    speakerId: "boya",
    content: "声音向远处铺开。",
  }, clock);
  state = applyHostInvitation(state, "你怎么看？", {action:"ask_user",decisionSummary:"听取意见",unresolvedIntentIds:[]}, clock);
  state = recordUserMessage(
    state,
    "画面是一片深蓝色的开阔山谷，远处有强光，整体有很强的史诗感。",
    clock
  );
  const userMessage = state.messages.find((message) => message.role === "user")!;
  const musicianMessage = state.messages.find((message) => message.role === "musician")!;
  const draft = validDraft(musicianMessage.id, userMessage.id);
  draft.evidence = [{sourceId:userMessage.id, quote:"史诗感",kind:"feeling", fields:["atmosphere"]},{sourceId:userMessage.id,quote:userMessage.content,kind:"description",fields:["subject","space","palette","lighting","mustInclude"]}];
  draft.fields.atmosphere = {
    value: null,
    status: "missing",
    sourceIds: [],
  };
  draft.fields.personalMeaning = {
    value: null,
    status: "missing",
    sourceIds: [],
  };

  const result = await runVisualScribeAgent(
    { conversationState: state, musicContext: "" },
    async () => ({ content: JSON.stringify(draft), model: "test-model" })
  );

  assert.equal(result.fallback, false);
  assert.equal(result.brief.fields.atmosphere.status, "confirmed");
  assert.deepEqual(result.brief.fields.atmosphere.value, ["史诗感"]);
  assert.equal(
    result.brief.fields.atmosphere.sources.some((source) => source.sourceId === userMessage.id),
    true
  );
  assert.equal(
    assessVisualBriefSlots(result.brief.fields).find((slot) => slot.key === "meaning")?.status,
    "filled"
  );
});

test("the user's complete knight scene fills all four visual slots in one expression", async () => {
  const clock = runtime();
  let state = createConversationState({
    id: "conversation-knight",
    sessionId: "session-knight",
    musicProfileId: "music-knight",
    selectedMusicianIds: ["mozart", "beethoven", "armstrong"],
  }, clock);
  state = { ...state, status: "awaiting-user", turnOwner: "user" };
  state = recordUserMessage(
    state,
    "史诗感，一名骑士拿着宝剑站在黑暗城堡前面，巨龙盘踞在城堡之上，对着骑士张大嘴巴怒吼，骑士无所畏惧，毅然站立",
    clock
  );

  const result = await runVisualScribeAgent(
    { conversationState: state, musicContext: "" },
    async () => {
      const user = state.messages.at(-1)!;
      const fields = Object.fromEntries(Object.keys(validDraft("", "").fields).map(key => [key,{status:"missing",sourceIds:[],value:null}]));
      const confirmed = (value:string) => ({status:"confirmed",value,sourceIds:[user.id]});
      return {model:"fixture",content:JSON.stringify({
        evidence:[{kind:"feeling",sourceId:user.id,quote:"史诗感",fields:["atmosphere","personalMeaning"]},
          {kind:"description",sourceId:user.id,quote:user.content,fields:["space","subject","lighting"]}],
        fields:{...fields,subject:confirmed("骑士、城堡和巨龙"),lighting:confirmed("黑暗"),space:confirmed("巨龙盘踞城堡上方"),personalMeaning:confirmed("史诗感")}
      })};
    }
  );

  assert.equal(result.brief.fields.subject.status, "confirmed");
  assert.match(String(result.brief.fields.subject.value), /骑士.*城堡.*巨龙/);
  assert.equal(result.brief.fields.space.status, "confirmed");
  assert.equal(result.brief.fields.lighting.status, "confirmed");
  assert.deepEqual(result.brief.fields.atmosphere.value, ["史诗感"]);
  assert.equal(result.brief.readiness.ready, true);
});

test("a model cannot label a plain scene opinion as confirmed personal meaning", () => {
  const { state, musicianMessage, userMessage } = scribeFixture();
  const plainState = {
    ...state,
    messages: state.messages.map((message) =>
      message.id === userMessage.id
        ? { ...message, content: "我觉得海面下有一座巨大的冰山。" }
        : message
    ),
  };
  const draft = validDraft(musicianMessage.id, userMessage.id);
  draft.fields.personalMeaning = {
    value: "用户把冰山视为内心力量",
    status: "confirmed",
    sourceIds: [userMessage.id],
  };

  const errors = validateVisualScribeDraft(draft, {
    conversationState: plainState,
    musicContext: "动态逐渐增强。",
  });
  assert.match(errors.join(" "), /personalMeaning confirmed field lacks a matching user quote/);
});

test("an explicit first-person emotional effect can support personal meaning", () => {
  const { state, musicianMessage, userMessage } = scribeFixture();
  const expressiveState = {
    ...state,
    messages: state.messages.map((message) =>
      message.id === userMessage.id
        ? { ...message, content: "深蓝夜空下的灯塔让我平静。" }
        : message
    ),
  };
  const draft = validDraft(musicianMessage.id, userMessage.id);
  draft.fields.personalMeaning = {
    value: "灯塔让我平静",
    status: "confirmed",
    sourceIds: [userMessage.id],
  };
  draft.evidence = [{sourceId:userMessage.id,quote:"灯塔让我平静",kind:"feeling",fields:["personalMeaning"]}];
  const errors = validateVisualScribeDraft(draft, {
    conversationState: expressiveState,
    musicContext: "",
  });
  assert.equal(errors.some((error) => error.includes("personalMeaning")), false);
});

test("musician or music suggestions do not fill a user evidence slot", () => {
  const fields = createEmptyVisualBrief({
    conversationId: "suggested-conversation",
    musicProfileId: "suggested-music",
  }).fields;
  fields.subject = { value: "远处的一道人影", status: "confirmed", sources: [] };
  fields.space = { value: "远处的开放空间", status: "suggested", sources: [] };
  fields.motion = { value: ["向外扩散"], status: "suggested", sources: [] };
  fields.lighting = { value: "冷光", status: "suggested", sources: [] };
  fields.personalMeaning = { value: "不想丢掉疏离感", status: "confirmed", sources: [] };

  const slots = assessVisualBriefSlots(fields);
  assert.equal(slots.find((slot) => slot.key === "scene")?.status, "filled");
  assert.equal(slots.find((slot) => slot.key === "spatial")?.status, "partial");
  assert.equal(slots.find((slot) => slot.key === "sensory")?.status, "partial");
  assert.equal(slots.find((slot) => slot.key === "meaning")?.status, "filled");
  assert.equal(calculateVisualBriefReadiness(fields).ready, false);
});

test("motion remains optional and cannot replace a missing spatial cue", () => {
  const fields = createEmptyVisualBrief({
    conversationId: "motion-only-conversation",
    musicProfileId: "motion-only-music",
  }).fields;
  fields.subject = { value: "一束冷光", status: "confirmed", sources: [] };
  fields.motion = { value: ["快速扩散"], status: "confirmed", sources: [] };
  fields.lighting = { value: "冷光", status: "confirmed", sources: [] };
  fields.atmosphere = { value: ["紧张"], status: "confirmed", sources: [] };

  const slots = assessVisualBriefSlots(fields);
  assert.equal(slots.find((slot) => slot.key === "spatial")?.status, "missing");
  assert.equal(calculateVisualBriefReadiness(fields).ready, false);
});

test("visual scribe repairs a confirmed field that lacks user evidence", async () => {
  const { state, musicianMessage, userMessage } = scribeFixture();
  const invalid = validDraft(musicianMessage.id, userMessage.id);
  invalid.fields.subject.sourceIds = [musicianMessage.id];
  let calls = 0;
  const result = await runVisualScribeAgent(
    { conversationState: state, musicContext: "动态逐渐增强。" },
    async () => {
      calls += 1;
      return {
        content: JSON.stringify(calls === 1 ? invalid : validDraft(musicianMessage.id, userMessage.id)),
        model: "test-model",
      };
    }
  );

  assert.equal(calls, 2);
  assert.equal(result.attempts, 2);
  assert.equal(result.fallback, false);
});

test("visual scribe falls back to traceable user evidence after repeated invalid sources", async () => {
  const { state, musicianMessage, userMessage } = scribeFixture();
  const invalid = validDraft(musicianMessage.id, userMessage.id);
  invalid.fields.lighting.sourceIds = ["invented-message"];
  const result = await runVisualScribeAgent(
    { conversationState: state, musicContext: "动态逐渐增强。" },
    async () => ({ content: JSON.stringify(invalid), model: "test-model" })
  );

  assert.equal(result.fallback, true);
  assert.equal(result.brief.version, 1);
  assert.equal(result.brief.fields.subject.status, "confirmed");
  assert.equal(result.brief.fields.subject.sources[0].sourceId, userMessage.id);
  assert.equal(result.brief.fields.personalMeaning.status, "confirmed");
  assert.equal(result.brief.fields.personalMeaning.value, invalid.fields.personalMeaning.value);
  assert.equal(result.brief.fields.personalMeaning.sources[0].sourceId, userMessage.id);
  assert.equal(result.brief.readiness.ready, true);
  assert.match(result.validationErrors.join(" "), /unknown sourceIds/);
});

test("visual scribe fallback retains raw evidence across free-form messages", async () => {
  const fixture = scribeFixture();
  const clock = runtime();
  let state = scheduleMusicianTurn(fixture.state, {
    speakerIds: ["boya"],
    stageSubtitle: "继续听动势。",
    userInvitation: "它怎样移动？",
  }, clock);
  state = recordMusicianMessage(state, {
    speakerId: "boya",
    content: "道路正在向远处收紧。",
  }, clock);
  state = applyHostInvitation(state, "你怎么看？", {action:"ask_user",decisionSummary:"听取意见",unresolvedIntentIds:[]}, clock);
  state = recordUserMessage(state, "道路从左下向右上快速抬升。", clock);

  const result = await runVisualScribeAgent(
    { conversationState: state, musicContext: "动态逐渐增强。" },
    async () => ({ content: "not-json", model: "test-model" })
  );

  assert.equal(result.fallback, true);
  assert.equal(result.brief.fields.subject.status,"missing");
  assert.deepEqual(result.brief.intent?.unclassified?.map(item => item.quote), [fixture.userMessage.content, "道路从左下向右上快速抬升。"]);
});

test("music analysis alone cannot create a visual subject", () => {
  const { state, musicianMessage, userMessage } = scribeFixture();
  const draft = validDraft(musicianMessage.id, userMessage.id);
  draft.fields.subject = {
    value: "一座山",
    status: "suggested",
    sourceIds: ["music-profile"],
  };
  const errors = validateVisualScribeDraft(draft, {
    conversationState: state,
    musicContext: "动态逐渐增强。",
  });
  assert.match(errors.join(" "), /subject cannot be created from music analysis alone/);
});

test("a confirmed value cannot change without a new user message", async () => {
  const { state, musicianMessage, userMessage } = scribeFixture();
  const initialDraft = validDraft(musicianMessage.id, userMessage.id);
  const initial = await runVisualScribeAgent(
    { conversationState: state, musicContext: "动态逐渐增强。" },
    async () => ({ content: JSON.stringify(initialDraft), model: "test-model" })
  );
  const changed = validDraft(musicianMessage.id, userMessage.id);
  changed.fields.subject.value = "一座没有来源的白塔";
  const input: VisualScribeInput = {
    conversationState: state,
    previousBrief: initial.brief,
    musicContext: "动态逐渐增强。",
  };
  const errors = validateVisualScribeDraft(changed, input);
  assert.match(errors.join(" "), /cannot change a confirmed value without new user evidence/);
});

test("a meaning-only follow-up cannot overwrite an established subject", async () => {
  const { state, musicianMessage, userMessage } = scribeFixture();
  const initial = await runVisualScribeAgent(
    { conversationState: state, musicContext: "动态逐渐增强。" },
    async () => ({
      content: JSON.stringify(validDraft(musicianMessage.id, userMessage.id)),
      model: "test-model",
    })
  );
  const meaningMessage = {
    ...userMessage,
    id: "meaning-only-follow-up",
    sequence: Math.max(...state.messages.map((message) => message.sequence)) + 1,
    content: "我希望画面留下被压住却仍向外扩张的力量感。",
  };
  const changed = validDraft(musicianMessage.id, userMessage.id);
  changed.fields.subject = {
    value: "被压住却仍向外扩张的力量感",
    status: "confirmed",
    sourceIds: [meaningMessage.id],
  };
  const errors = validateVisualScribeDraft(changed, {
    conversationState: { ...state, messages: [...state.messages, meaningMessage] },
    previousBrief: initial.brief,
    musicContext: "动态逐渐增强。",
  });

  assert.match(errors.join(" "), /subject confirmed field lacks a matching user quote/);
});

test("malformed previous briefs are rejected before the fallback path can use them", async () => {
  const { state, musicianMessage, userMessage } = scribeFixture();
  const initial = await runVisualScribeAgent(
    { conversationState: state, musicContext: "动态逐渐增强。" },
    async () => ({
      content: JSON.stringify(validDraft(musicianMessage.id, userMessage.id)),
      model: "test-model",
    })
  );
  const malformed = {
    ...initial.brief,
    fields: {
      ...initial.brief.fields,
      subject: { status: "confirmed", value: 42, sources: [] },
    },
  };
  assert.equal(parseVisualBrief(malformed), null);
});

test("a question is preserved without being promoted into a confirmed feeling", async () => {
  const {state,userMessage,musicianMessage}=scribeFixture();
  const question={...userMessage, id:"q2",content:"承受阻力，还是稳稳撑住时间？"};
  const draft=validDraft(musicianMessage.id,userMessage.id);
  draft.evidence!.push({kind:"question",sourceId:question.id,quote:question.content,fields:["personalMeaning"]});
  draft.fields.personalMeaning={status:"confirmed",sourceIds:["q2"],value:"承受阻力"};
  const result=await runVisualScribeAgent({conversationState:{...state,messages:[...state.messages,question]},musicContext:""},
    async()=>({model:"fixture",content:JSON.stringify(draft)}));
  assert.equal(result.brief.fields.personalMeaning.status,"missing");
  assert.equal(result.brief.fields.subject.status,"confirmed");
  assert.deepEqual(result.brief.intent?.unresolvedQuestionIds,["q2"]);
});
