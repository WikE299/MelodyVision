import assert from "node:assert/strict";
import test from "node:test";

import { characters } from "../lib/characters/index.ts";
import type { MusicProfile } from "../lib/contracts/index.ts";
import {
  createConversationState,
  recordMusicianMessage,
  recordUserMessage,
  scheduleMusicianTurn,
} from "../lib/conversation/index.ts";
import { runVisualScribeAgent } from "../lib/agents/visual-scribe/index.ts";
import {
  buildPromptDirectorInput,
  buildPromptDirectorInstruction,
  buildHumanPresenceNegativePrompt,
  getPromptDirectorUserSourceIds,
  inferHumanPresencePolicy,
  sanitizeImagePromptForProvider,
  type PromptDirectorCoCreationContext,
} from "../lib/prompts/image-gen.ts";
import {
  isMusicOnlyStyleDecision,
  MUSIC_ONLY_STYLE_ADAPTATION,
  selectMusicOnlyStyleDecision,
} from "../lib/prompts/style-matcher.ts";

function runtime() {
  let id = 0;
  return {
    createId: () => `prompt-v2-${++id}`,
    now: () => "2026-07-11T00:00:00.000Z",
  };
}

function createMusicProfile(id: string): MusicProfile {
  return {
    schemaVersion: "2.0.0",
    id,
    audio: { name: "test", sourceKind: "upload", durationSeconds: 45 },
    rhythm: { bpm: { value: 72, confidence: 0.8, evidenceIds: [] }, beatStrength: { value: 0.5, confidence: 0.8, evidenceIds: [] }, onsetDensity: { value: "sparse", confidence: 0.8, evidenceIds: [] } },
    tonality: { key: { value: "D", confidence: 0.6, evidenceIds: [] }, mode: { value: "minor", confidence: 0.6, evidenceIds: [] }, harmonicStability: { value: 0.7, confidence: 0.7, evidenceIds: [] } },
    dynamics: { averageEnergy: { value: 0.4, confidence: 0.8, evidenceIds: [] }, dynamicComplexity: { value: 0.6, confidence: 0.8, evidenceIds: [] } },
    timbre: { brightness: { value: 0.3, confidence: 0.8, evidenceIds: [] }, warmth: { value: 0.6, confidence: 0.8, evidenceIds: [] }, roughness: { value: 0.2, confidence: 0.8, evidenceIds: [] }, noisiness: { value: 0.1, confidence: 0.8, evidenceIds: [] } },
    sections: [],
    semantics: { moods: [], genres: [], instruments: [], textures: [], motions: [], spaces: [] },
    warnings: [],
  } as unknown as MusicProfile;
}

test("Version 2 prompt input preserves VisualBrief fields and exact source references", async () => {
  const clock = runtime();
  let state = createConversationState({
    id: "conversation-prompt-v2",
    sessionId: "session-prompt-v2",
    musicProfileId: "music-prompt-v2",
    selectedMusicianIds: ["boya"],
  }, clock);
  state = scheduleMusicianTurn(state, {
    speakerIds: ["boya"],
    stageSubtitle: "先听伯牙。",
    userInvitation: "你看见了什么？",
  }, clock);
  state = recordMusicianMessage(state, {
    speakerId: "boya",
    content: "声音贴着地面延伸，边缘有细微颤动。",
  }, clock);
  state = recordUserMessage(state, "我看见一条深蓝色的河，水面必须有一道金光。", clock);
  const musicianMessage = state.messages.find((message) => message.role === "musician")!;
  const userMessage = state.messages.find((message) => message.role === "user")!;
  const scribe = await runVisualScribeAgent(
    { conversationState: state, musicContext: "能量缓慢上升。" },
    async () => ({
      model: "test-model",
      content: JSON.stringify({
        fields: {
          subject: { value: "一条深蓝色的河", status: "confirmed", sourceIds: [userMessage.id] },
          space: { value: "开阔的夜间河面", status: "confirmed", sourceIds: [userMessage.id] },
          composition: { value: "河流向画面深处收束", status: "suggested", sourceIds: [musicianMessage.id, userMessage.id] },
          motion: { value: ["贴地延伸", "轻微颤动"], status: "suggested", sourceIds: [musicianMessage.id] },
          materials: { value: ["平滑水面"], status: "suggested", sourceIds: [userMessage.id] },
          palette: { value: ["深蓝", "金色"], status: "confirmed", sourceIds: [userMessage.id] },
          lighting: { value: "水面一道金光", status: "confirmed", sourceIds: [userMessage.id] },
          atmosphere: { value: ["克制", "安静"], status: "suggested", sourceIds: [musicianMessage.id] },
          personalMeaning: { value: "黑暗中仍被托住的希望", status: "confirmed", sourceIds: [userMessage.id] },
          mustInclude: { value: ["深蓝色河流", "水面金光"], status: "confirmed", sourceIds: [userMessage.id] },
          mustAvoid: { value: ["人物"], status: "confirmed", sourceIds: [userMessage.id] },
        },
      }),
    })
  );
  const musicProfile = createMusicProfile("music-prompt-v2");

  const input = buildPromptDirectorInput(
    characters,
    [{ characterId: "boya", text: musicianMessage.content }],
    { style: "自动", mood: "自动", tone: "自动" },
    userMessage.content,
    {},
    { musicProfile, visualBrief: scribe.brief, conversationState: state }
  );
  const subject = input.coCreation?.visualBrief.fields.find((field) => field.field === "subject");
  const subjectSource = scribe.brief.fields.subject.sources[0];

  assert.equal(input.musicProfile?.id, musicProfile.id);
  assert.equal(subject?.status, "confirmed");
  assert.deepEqual(subject?.sourceIds, [subjectSource.id]);
  assert.equal(
    input.coCreation?.sources.find((source) => source.id === subjectSource.id)?.excerpt,
    userMessage.content
  );
  assert.equal(
    input.coCreation?.sources.find((source) => source.id === userMessage.id)?.kind,
    "user-message"
  );
  assert.deepEqual(getPromptDirectorUserSourceIds(input.coCreation!), [userMessage.id]);

  const instruction = buildPromptDirectorInstruction(input);
  assert.match(instruction, /coCreation\.visualBrief is the authoritative visual plan/);
  assert.match(instruction, /mustInclude and mustAvoid always use constraint priority/);
  assert.match(instruction, /independent primary evidence/);
  assert.match(instruction, new RegExp(subjectSource.id));
  assert.match(instruction, /深蓝色的河/);
});

test("direct baseline prompt input contains music evidence and no co-creation data", () => {
  const musicProfile = createMusicProfile("music-baseline-v2");
  const lockedStyleDecision = selectMusicOnlyStyleDecision({ musicProfile }).decision;
  const input = buildPromptDirectorInput(
    characters,
    [],
    { style: "自动", mood: "自动", tone: "自动" },
    "",
    {
      analysisEngine: "rich",
      description: "节奏逐渐推进，音色由暗转亮。",
      energy: "中等",
      brightness: "明亮",
      segments: [{ energy: "舒缓", brightness: "柔和", motion: "流动", texture: "延展" }],
    },
    { musicProfile },
    "direct_baseline",
    {
      selectionScope: "shared_music_only",
      lockedStyleDecision,
    }
  );

  assert.equal(input.generationRole, "direct_baseline");
  assert.deepEqual(input.comments, []);
  assert.equal(input.userNote, "");
  assert.equal(input.musicProfile?.id, musicProfile.id);
  assert.equal(input.coCreation, undefined);
  assert.equal(input.styleSelectionScope, "shared_music_only");
  assert.deepEqual(input.lockedStyleDecision, lockedStyleDecision);
  const instruction = buildPromptDirectorInstruction(input);
  assert.match(instruction, /music-only reference condition/);
  assert.match(instruction, /sourceMappings.*must be empty/);
  assert.match(instruction, /Copy lockedStyleDecision into styleDecision exactly/);
  assert.match(instruction, /changing it would invalidate the comparison/);
  assert.doesNotMatch(instruction, /Treat these co-created fields as authoritative/);
});

test("music-only style selection cannot carry user scenes into a paired baseline", () => {
  const musicProfile = createMusicProfile("music-style-isolation");
  const first = selectMusicOnlyStyleDecision({
    musicProfile,
    musicAnalysis: { description: "USER_SENTINEL_ICEBERG beneath a black ocean" },
  });
  const second = selectMusicOnlyStyleDecision({ musicProfile });

  assert.equal(first.decision.primaryStyleId, second.decision.primaryStyleId);
  assert.equal(first.decision.adaptation, MUSIC_ONLY_STYLE_ADAPTATION);
  assert.equal(first.decision.secondaryTechnique, "");
  assert.equal(isMusicOnlyStyleDecision(first.decision), true);
  assert.ok(first.decision.evidence.every((item) => item.startsWith("music:")));
  assert.doesNotMatch(JSON.stringify(first.decision), /USER_SENTINEL_ICEBERG|black ocean/i);
});

test("music-only style selection remains diverse across strong music metadata cues", () => {
  const cases = [
    { id: "electronic", tags: ["electronic", "synth", "pulse"], expected: "pixel_8bit" },
    { id: "traditional", tags: ["古琴", "中国传统", "留白"], expected: "ink_animation" },
    { id: "cinematic", tags: ["cinematic", "filmscore", "soundtrack"], expected: "live_action_cinema" },
    { id: "ambient", tags: ["ambient", "peaceful", "warm"], expected: "luminous_cinematic_anime" },
    { id: "playful", tags: ["playful", "cheerful", "pop"], expected: "chibi_3d" },
  ];
  const selected = cases.map(({ id, tags, expected }) => {
    const profile = createMusicProfile(`music-style-${id}`);
    profile.audio.contentHash = `hash-${id}`;
    const decision = selectMusicOnlyStyleDecision({
      musicProfile: profile,
      musicAnalysis: { sourceMetadata: { title: id, tags } },
    }).decision;
    assert.equal(decision.primaryStyleId, expected);
    return decision.primaryStyleId;
  });

  assert.equal(new Set(selected).size, cases.length);
});

test("an energetic dark ambient track does not default to oil or a soft puppet medium", () => {
  const profile = createMusicProfile("music-style-energetic-ambient");
  profile.audio.contentHash = "019a54f65d08f2bcb954b252ba189e206a02c9069bd6f18235e5862abe7220c3";
  profile.rhythm.bpm.value = 123.05;
  profile.rhythm.beatStrength.value = 0.997;
  profile.dynamics.averageEnergy.value = 0.627;
  profile.dynamics.dynamicComplexity.value = 0.185;
  profile.timbre.brightness.value = 0.14;
  profile.timbre.warmth.value = 0.75;
  profile.timbre.roughness.value = 0.434;

  const match = selectMusicOnlyStyleDecision({
    musicProfile: profile,
    musicAnalysis: { sourceMetadata: { tags: ["ambient"] } },
  });

  assert.equal(match.decision.primaryStyleId, "dramatic_graphic_manga");
  assert.notEqual(match.decision.primaryStyleId, "expressive_oil");
  assert.notEqual(match.decision.primaryStyleId, "felt_puppet");
});

test("provider prompt sanitizer translates known IP references into generic visual traits", () => {
  const prompt = sanitizeImagePromptForProvider(
    "A Tom and Jerry scene with 汤姆猫 dancing, in the style of Famous Artist."
  );

  assert.doesNotMatch(prompt, /Tom|Jerry|汤姆猫|Famous Artist/i);
  assert.match(prompt, /playful slapstick chase rhythm/);
  assert.match(prompt, /blue-gray ribbon sculpture/);
  assert.match(prompt, /original visual language/);
});

function humanContext(userMessages: string[], mustAvoid: string[] = []): PromptDirectorCoCreationContext {
  const sources = userMessages.map((excerpt, index) => ({
    id: `message-${index + 1}`,
    kind: "user-message",
    sourceId: `message-${index + 1}`,
    speakerId: "user",
    excerpt,
  }));
  return {
    visualBrief: {
      id: "brief-human-policy",
      version: 1,
      status: "collecting",
      readiness: {
        score: 0.5,
        ready: false,
        presentFields: [],
        missingFields: [],
        conflictedFields: [],
        reasons: [],
      },
      fields: mustAvoid.length
        ? [{
            field: "mustAvoid",
            value: mustAvoid,
            status: "confirmed",
            sourceIds: [sources.at(-1)?.id || "message-1"],
          }]
        : [],
    },
    sources,
  };
}

test("human presence policy defaults to none and ignores musician-only suggestions", () => {
  const coCreation = humanContext([]);
  coCreation.sources.push({
    id: "musician-1",
    kind: "musician-message",
    sourceId: "musician-1",
    speakerId: "boya",
    excerpt: "可以加入一个站在河边的人。",
  });
  const policy = inferHumanPresencePolicy({ generationRole: "co_created", coCreation });

  assert.equal(policy.mode, "none");
  assert.match(buildHumanPresenceNegativePrompt(policy), /people/);
});

test("human presence policy uses implied mode for a user-requested distant back view", () => {
  const policy = inferHumanPresencePolicy({
    generationRole: "co_created",
    coCreation: humanContext(["远处有一个女孩的背影，站在风里。"]),
  });

  assert.equal(policy.mode, "implied");
  assert.equal(policy.count, "single");
  assert.deepEqual(policy.evidenceSourceIds, ["message-1"]);
  assert.doesNotMatch(buildHumanPresenceNegativePrompt(policy), /(?:^|, )people(?:,|$)/);
  assert.match(buildHumanPresenceNegativePrompt(policy), /deformed hands/);
});

test("human presence policy allows an explicit visible person and preserves count", () => {
  const policy = inferHumanPresencePolicy({
    generationRole: "co_created",
    coCreation: humanContext(["画面中心是一对母女，她们并肩坐在窗边。"]),
  });

  assert.equal(policy.mode, "visible");
  assert.equal(policy.count, "pair");
  assert.match(policy.reason, /visible human subject/);
});

test("human presence policy recognizes a user-authored knight but not an excluded one", () => {
  const included = inferHumanPresencePolicy({
    generationRole: "co_created",
    coCreation: humanContext(["一个骑士手持长剑，站在城堡前。"]),
  });
  const excluded = inferHumanPresencePolicy({
    generationRole: "co_created",
    coCreation: humanContext(["不要画骑士，只要城堡和龙。"]),
  });

  assert.equal(included.mode, "visible");
  assert.equal(excluded.mode, "none");
  assert.doesNotMatch(buildHumanPresenceNegativePrompt(included), /(?:^|, )people(?:,|$)/);
});

test("human presence policy honors the latest user exclusion and VisualBrief mustAvoid", () => {
  const latestExclusion = inferHumanPresencePolicy({
    generationRole: "co_created",
    coCreation: humanContext(["画面里有一个男人。", "还是不要出现人物，只留下空椅子。"]),
  });
  const explicitConstraint = inferHumanPresencePolicy({
    generationRole: "co_created",
    coCreation: humanContext(["画面里有一个男人。"], ["人物", "人脸"]),
  });

  assert.equal(latestExclusion.mode, "none");
  assert.equal(explicitConstraint.mode, "none");
  assert.match(explicitConstraint.reason, /VisualBrief explicitly excludes/);
});

test("human presence policy follows the last clause without treating ordinary Chinese words as people", () => {
  const revisedToPerson = inferHumanPresencePolicy({
    generationRole: "co_created",
    coCreation: humanContext(["不要空无一人，我希望有一个女孩站在窗边。"]),
  });
  const ordinaryPhrase = inferHumanPresencePolicy({
    generationRole: "co_created",
    coCreation: humanContext(["这个画面令人平静，像没有边界的天空。"]),
  });
  const emptyScene = inferHumanPresencePolicy({
    generationRole: "co_created",
    coCreation: humanContext(["房间里没有人，只有一把空椅子。"]),
  });
  const regeneratedPrompt = inferHumanPresencePolicy({
    generationRole: "co_created",
    userNote: "One adult woman in a blue dress stands alone in a golden corridor.",
  });

  assert.equal(revisedToPerson.mode, "visible");
  assert.equal(ordinaryPhrase.mode, "none");
  assert.equal(emptyScene.mode, "none");
  assert.equal(regeneratedPrompt.mode, "visible");
});
