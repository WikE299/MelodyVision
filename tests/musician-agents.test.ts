import assert from "node:assert/strict";
import test from "node:test";

import { characters } from "../lib/characters/index.ts";
import {
  MUSICIAN_PROFILE_VERSION,
  buildMusicianAgentPrompt,
  evaluateMusicianComment,
  isUsableMusicianComment,
  musicianAgentProfiles,
  runMusicianAgent,
} from "../lib/agents/musicians/index.ts";

const OLD_CATCHPHRASES = [
  "弦外之音，方可入耳",
  "声无哀乐，尔自扰之",
  "胡笳一声兮断人肠",
  "二泉映月，月映二泉",
  "声音没有边界",
  "一切音乐，终为荣耀神与涤净心灵而作",
  "旋律若是天成，何必苦苦雕琢",
  "我要扼住命运的咽喉",
  "我们吹的不是曲子，是日子",
  "好歌，要让不识谱的人也能唱",
];

test("all ten selectable musicians have one complete agent profile", () => {
  assert.equal(musicianAgentProfiles.length, 10);
  assert.deepEqual(
    musicianAgentProfiles.map((profile) => profile.id).sort(),
    characters.map((character) => character.id).sort()
  );

  for (const profile of musicianAgentProfiles) {
    assert.ok(profile.listeningLenses.length >= 3, `${profile.id} needs multiple listening lenses`);
    assert.ok(profile.interpretiveTensions.length >= 3, `${profile.id} needs internal tensions`);
    assert.ok(profile.visualSensibilities.length >= 3, `${profile.id} needs visual sensitivities`);
    assert.ok(profile.avoidPatterns.length >= 4, `${profile.id} needs anti-caricature rules`);
    assert.ok(profile.independentListening.evidencePriority.length >= 3, `${profile.id} needs evidence priorities`);
    assert.ok(profile.independentListening.reasoningPath.length >= 3, `${profile.id} needs a reasoning path`);
    assert.ok(profile.independentListening.identityMarkers.length >= 5, `${profile.id} needs identity markers`);
    assert.ok(profile.independentListening.forbiddenShortcuts.length >= 3, `${profile.id} needs shortcut guards`);
  }
});

test("profiles do not contain the old fixed catchphrases", () => {
  const serialized = JSON.stringify(musicianAgentProfiles);
  for (const catchphrase of OLD_CATCHPHRASES) {
    assert.equal(serialized.includes(catchphrase), false, catchphrase);
  }
});

test("independent listening profiles remain distinguishable without catchphrases", () => {
  assert.equal(
    new Set(musicianAgentProfiles.map((profile) => profile.independentListening.responseShape)).size,
    musicianAgentProfiles.length
  );

  for (let left = 0; left < musicianAgentProfiles.length; left += 1) {
    for (let right = left + 1; right < musicianAgentProfiles.length; right += 1) {
      const leftMarkers = new Set(musicianAgentProfiles[left].independentListening.identityMarkers);
      const rightMarkers = musicianAgentProfiles[right].independentListening.identityMarkers;
      const overlap = rightMarkers.filter((marker) => leftMarkers.has(marker));
      assert.ok(
        overlap.length <= 2,
        `${musicianAgentProfiles[left].id} and ${musicianAgentProfiles[right].id} share too many identity markers`
      );
    }
  }
});

test("the reflective prompt forms an independent reading before relating to the user", () => {
  const prompt = buildMusicianAgentPrompt({
    profile: musicianAgentProfiles[0],
    musicContext: "动态逐渐抬升，声音线条保持流动。",
    userNote: "我想到一条夜路。",
  });

  assert.match(prompt, /先不依赖用户意象/);
  assert.match(prompt, /至少一个用户没有说过的新观察/);
  assert.match(prompt, /用户表达是需要回应的参考，不是你的分析提纲/);
  assert.match(prompt, /推理路径/);
  assert.match(prompt, /本次主镜头/);
  assert.match(prompt, /问题是可选的/);
  assert.match(prompt, /我想到一条夜路/);
  assert.doesNotMatch(prompt, /弦外之音，方可入耳/);
  assert.doesNotMatch(prompt, /其他音乐家已经提出|shared_transcript|共同对话/);
});

test("the runner loads one profile and removes analysis jargon from display text", async () => {
  let capturedPrompt = "";
  const result = await runMusicianAgent(
    {
      profile: musicianAgentProfiles[0],
      musicContext: "结构证据",
    },
    async (request) => {
      capturedPrompt = request.systemPrompt;
      return {
        content: "## 伯牙：\n- 30秒附近的长线条在120 BPM下缓缓松开，余音没有急着结束，反而像在等待远处的回应。画面可以留下两层距离，让靠近与退后同时存在。",
        model: "test-model",
        usage: { inputTokens: 10, outputTokens: 20 },
      };
    }
  );

  assert.match(capturedPrompt, /伯牙/);
  assert.doesNotMatch(result.comment, /30秒/);
  assert.doesNotMatch(result.comment, /120 BPM/);
  assert.doesNotMatch(result.comment, /^伯牙：/);
  assert.equal(result.profileVersion, MUSICIAN_PROFILE_VERSION);
  assert.equal(result.model, "test-model");
  assert.equal(result.attempts, 1);
  assert.equal(result.validation.passed, true);
  assert.ok(result.focusLens.length > 0);
});

test("the runner retries an empty model response once", async () => {
  let calls = 0;
  const result = await runMusicianAgent(
    {
      profile: musicianAgentProfiles.find((profile) => profile.id === "beethoven")!,
      musicContext: "动机受阻后重新推进。",
    },
    async () => {
      calls += 1;
      return {
        content: calls === 1
          ? "……"
          : "短小的动机不断撞上阻力，又换了方向继续推进。它不是把力量重复得更响，而是在受压后重新组织自己，画面中心也因此慢慢形成。",
        model: "test-model",
      };
    }
  );

  assert.equal(calls, 2);
  assert.equal(result.attempts, 2);
  assert.match(result.comment, /重新组织/);
});

test("the validator retries a generic user-led response", async () => {
  const profile = musicianAgentProfiles.find((item) => item.id === "armstrong")!;
  let calls = 0;
  const result = await runMusicianAgent(
    {
      profile,
      musicContext: "重拍略有弹性，乐句之间留有短促呼吸。",
      userNote: "我看见雨中的街道。",
    },
    async () => {
      calls += 1;
      return {
        content: calls === 1
          ? "你提到雨中的街道，我也觉得这条街道很安静，雨水落在地面上，画面慢慢向远处展开。"
          : "拍子没有把声音钉死，重音前后的松紧像一口气把身体带了起来。你的雨景可以保留，但更值得画的是几道轨迹彼此让位后重新汇合。",
        model: "test-model",
      };
    }
  );

  assert.equal(calls, 2);
  assert.equal(result.validation.passed, true);
  assert.match(result.comment, /拍子/);
});

test("a complete independent comment does not need to end with a question", () => {
  const profile = musicianAgentProfiles.find((item) => item.id === "bach")!;
  const comment = "两条声部并没有争夺前景，而是在不同高度共同承重。反复让结构逐渐透出光线，画面可以保留清楚的层次，而不必增加新的故事。";
  assert.equal(isUsableMusicianComment(comment), true);
  assert.deepEqual(
    evaluateMusicianComment(comment, { profile, musicContext: "复调线条交错。" }),
    { passed: true, reasons: [] }
  );
});
