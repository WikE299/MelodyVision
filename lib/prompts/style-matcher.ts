import type { MusicProfile } from "../contracts/music-profile.ts";
import {
  STYLE_CATALOG,
  createCatalogStyleDecision,
  isStyleDecision,
  type StyleDecision,
} from "./style-catalog.ts";

export const MUSIC_STYLE_SELECTOR_VERSION = "music-style-v1.2.0";
export const MUSIC_ONLY_STYLE_ADAPTATION =
  "Apply this medium to the independently derived visual concept without importing any subject, scene, palette, composition, or user-authored detail from another generation run.";

type StyleScoreMap = Record<string, number>;

function descriptorValue(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value && typeof value === "object" && "value" in value) {
    const nested = (value as { value?: unknown }).value;
    if (typeof nested === "number" && Number.isFinite(nested)) return nested;
  }
  return fallback;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function semanticText(
  profile: MusicProfile | null,
  musicAnalysis?: Record<string, unknown> | null
): string {
  return JSON.stringify({
    audioName: profile?.audio.name || "",
    semantics: profile?.semantics || {},
    description: musicAnalysis?.description,
    mood: musicAnalysis?.mood,
    sourceMetadata: musicAnalysis?.sourceMetadata,
    semanticCandidates: musicAnalysis?.semanticCandidates,
    tonalityCandidate: musicAnalysis?.tonalityCandidate,
  }).toLowerCase();
}

function includesAny(text: string, terms: string[]): number {
  return terms.some((term) => text.includes(term)) ? 1 : 0;
}

function roundScore(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export interface MusicStyleMatch {
  decision: StyleDecision;
  scoreBreakdown: StyleScoreMap;
  selectorVersion: string;
}

export function selectMusicOnlyStyleDecision(input: {
  musicProfile: MusicProfile | null;
  musicAnalysis?: Record<string, unknown> | null;
}): MusicStyleMatch {
  const profile = input.musicProfile;
  const rhythm = profile?.rhythm;
  const dynamics = profile?.dynamics;
  const timbre = profile?.timbre;
  const bpm = descriptorValue(rhythm?.bpm, descriptorValue(input.musicAnalysis?.bpm, 100));
  const beat = clamp01(descriptorValue(rhythm?.beatStrength, 0.5));
  const energy = clamp01(descriptorValue(dynamics?.averageEnergy, 0.5));
  const complexity = clamp01(descriptorValue(dynamics?.dynamicComplexity, 0.35));
  const brightness = clamp01(descriptorValue(timbre?.brightness, 0.5));
  const warmth = clamp01(descriptorValue(timbre?.warmth, 0.5));
  const roughness = clamp01(descriptorValue(timbre?.roughness, 0.35));
  const noisiness = clamp01(descriptorValue(timbre?.noisiness, 0.2));
  const stability = clamp01(descriptorValue(profile?.tonality.harmonicStability, 0.5));
  const onsetDensity = String(rhythm?.onsetDensity?.value || input.musicAnalysis?.onsetDensity || "").toLowerCase();
  const dense = /dense|密集/.test(onsetDensity) ? 1 : 0;
  const sparse = /sparse|稀疏/.test(onsetDensity) ? 1 : 0;
  const fast = clamp01((bpm - 70) / 90);
  const slow = 1 - fast;
  const semantics = semanticText(profile, input.musicAnalysis);

  const electronicSignal = includesAny(semantics, [
    "chiptune", "8-bit", "8bit", "synth", "electronic", "digital", "电子", "合成器",
  ]);
  const lyricalSignal = includesAny(semantics, [
    "lyrical", "peaceful", "atmospheric", "open", "sky", "抒情", "宁静", "清亮", "开阔",
  ]);
  const orchestralSignal = includesAny(semantics, [
    "orchestral", "symphony", "classical", "baroque", "cello", "strings", "交响", "古典", "巴洛克", "大提琴", "弦乐",
  ]);
  const dramaticSignal = includesAny(semantics, [
    "dramatic", "tragic", "tense", "forceful", "energetic", "explosive", "激烈", "戏剧", "高能量", "爆发",
  ]);
  const cinematicSignal = includesAny(semantics, [
    "cinematic", "filmscore", "soundtrack", "narrative", "acoustic", "电影", "配乐", "叙事",
  ]);
  const tactileSignal = includesAny(semantics, [
    "percussive", "granular", "experimental", "quirky", "improvis", "颗粒", "实验", "打击", "即兴",
  ]);
  const folkSignal = includesAny(semantics, [
    "folk", "naive", "childlike", "spontaneous", "民歌", "童趣", "天真", "自由",
  ]);
  const softSignal = includesAny(semantics, [
    "soft", "gentle", "intimate", "warm", "peaceful", "柔软", "温暖", "亲密",
  ]);
  const ambientSignal = includesAny(semantics, ["ambient", "atmospheric", "环境", "氛围"]);
  const playfulSignal = includesAny(semantics, [
    "playful", "cheerful", "bouncy", "pop", "lighthearted", "欢快", "活泼", "轻快",
  ]);
  const traditionalSignal = includesAny(semantics, [
    "traditional", "guqin", "erhu", "oriental", "chinese folk", "古琴", "二胡", "中国传统", "民乐", "东方", "留白",
  ]);

  const scores: StyleScoreMap = {
    pixel_8bit:
      beat * 0.22 + dense * 0.08 + fast * 0.12 + brightness * 0.18 +
      electronicSignal * 1.65,
    luminous_cinematic_anime:
      brightness * 0.55 + stability * 0.24 + (1 - roughness) * 0.18 + complexity * 0.16 +
      lyricalSignal * 1.35 + ambientSignal * 0.35,
    expressive_oil:
      energy * 0.25 + complexity * 0.52 + roughness * 0.38 + (1 - brightness) * 0.12 +
      orchestralSignal * 1.25 +
      includesAny(semantics, ["complex", "heavy", "rough", "厚重", "复杂", "粗粝"]) * 0.65,
    dramatic_graphic_manga:
      energy * 0.5 + beat * 0.22 + fast * 0.2 + complexity * 0.25 +
      dramaticSignal * 1.35,
    live_action_cinema:
      stability * 0.3 + complexity * 0.25 + (1 - noisiness) * 0.18 + energy * 0.12 +
      cinematicSignal * 1.5,
    clay_stop_motion:
      roughness * 0.42 + noisiness * 0.36 + beat * 0.18 + complexity * 0.18 +
      tactileSignal * 1.4,
    crayon_drawing:
      brightness * 0.42 + (1 - complexity) * 0.32 + (1 - roughness) * 0.16 + fast * 0.12 +
      folkSignal * 1.35,
    felt_puppet:
      warmth * 0.48 + slow * 0.2 + (1 - energy) * 0.18 + (1 - complexity) * 0.2 +
      softSignal * 1.35 + ambientSignal * (1 - energy) * (1 - beat) * 0.6,
    chibi_3d:
      beat * 0.28 + brightness * 0.3 + fast * 0.2 + (1 - complexity) * 0.16 +
      playfulSignal * 1.45,
    ink_animation:
      sparse * 0.28 + slow * 0.18 + (1 - energy) * 0.22 + (1 - noisiness) * 0.1 + complexity * 0.12 +
      traditionalSignal * 1.65 +
      includesAny(semantics, ["flowing", "breath", "流动", "气息"]) * 0.45,
  };

  const ranked = STYLE_CATALOG
    .map((card) => ({ card, score: roundScore(scores[card.id] || 0) }))
    .sort((left, right) => right.score - left.score || left.card.id.localeCompare(right.card.id));
  const topScore = ranked[0]?.score || 0;
  const closeCandidates = ranked.filter((candidate) => topScore - candidate.score <= 0.14).slice(0, 3);
  const audioIdentity = profile?.audio.contentHash || profile?.id || JSON.stringify(input.musicAnalysis || {});
  const winner = closeCandidates[stableHash(audioIdentity) % closeCandidates.length] || ranked[0];
  const margin = winner.score - (ranked.find((candidate) => candidate.card.id !== winner.card.id)?.score || 0);
  const confidence = clamp01(0.48 + Math.max(0, margin) * 0.22 + (profile ? 0.12 : 0));
  const evidence = [
    `music:rhythm.bpm=${roundScore(bpm)}`,
    `music:rhythm.beatStrength=${roundScore(beat)}`,
    `music:dynamics.averageEnergy=${roundScore(energy)}`,
    `music:dynamics.dynamicComplexity=${roundScore(complexity)}`,
    `music:timbre.brightness=${roundScore(brightness)}`,
    `music:timbre.warmth=${roundScore(warmth)}`,
    `music:timbre.roughness=${roundScore(roughness)}`,
  ];
  const decision = createCatalogStyleDecision(winner.card, evidence);
  decision.confidence = roundScore(confidence);
  decision.adaptation = MUSIC_ONLY_STYLE_ADAPTATION;
  decision.secondaryTechnique = "";

  return {
    decision,
    scoreBreakdown: Object.fromEntries(
      Object.entries(scores).map(([id, score]) => [id, roundScore(score)])
    ),
    selectorVersion: MUSIC_STYLE_SELECTOR_VERSION,
  };
}

export function isMusicOnlyStyleDecision(decision: unknown): decision is StyleDecision {
  return Boolean(
    isStyleDecision(decision) &&
    decision.adaptation === MUSIC_ONLY_STYLE_ADAPTATION &&
    decision.secondaryTechnique === "" &&
    decision.evidence.length > 0 &&
    decision.evidence.every((item) => item.startsWith("music:"))
  );
}
