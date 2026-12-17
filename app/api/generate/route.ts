import { NextRequest } from "next/server";
import { composeCommentInfluence, deliveredContribution, resolveCommentFeedback, splitPromptParts } from "@/lib/conversation/comment-feedback";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  formatCompactMusicEvidence,
  buildHumanPresenceInstruction,
  buildHumanPresenceNegativePrompt,
  buildPromptDirectorInput,
  buildPromptDirectorInstruction,
  buildPromptDirectorRepairInstruction,
  getPromptDirectorUserSourceIds,
  inferHumanPresencePolicy,
  sanitizeImagePromptForProvider,
  PromptDirectorBrief,
  PromptDirectorInput,
  type HumanPresencePolicy,
} from "@/lib/prompts/image-gen";
import {
  callImagePromptSafetyRewrite,
  callPromptDirector,
  callPromptDirectorRepair,
  PromptDirectorResult,
} from "@/lib/llm";
import { characters } from "@/lib/characters";
import { buildVisualPresetPrompt } from "@/lib/prompts/visual-presets";
import {
  applyLockedStyleDecision,
  selectFallbackStyleDecision,
  validateStyleExecution,
  type StyleDecision,
} from "@/lib/prompts/style-catalog";
import {
  isMusicOnlyStyleDecision,
  curateMusic,
} from "@/lib/prompts/style-matcher";
import { insertGenerationRun } from "@/lib/db/generation-runs";
import { getAudioAnalysisForTrial } from "@/lib/db/research-data";
import {
  isGenerationRole,
  isInteractiveCondition,
  type ConversationState,
  type GenerationRole,
  type InteractiveCondition,
  type MusicProfile,
  type VisualBrief,
} from "@/lib/contracts";
import { parseConversationState } from "@/lib/conversation";
import { assertCoCreationGenerationReady } from "@/lib/conversation/generation-readiness";
import { parseVisualBrief } from "@/lib/visual-brief";
import {
  completeBaselineJob,
  consumeBaselineJobLease,
  failBaselineJob,
  getStudyTrial,
  getStudyTrialStyleDecision,
  setStudyTrialMusicOnlyStyleDecision,
  updateStudyTrial,
} from "@/lib/db/study-trials";
import { usesSupabaseDatabase } from "@/lib/db";
import { persistGeneratedImage } from "@/lib/storage/generated-images";
import { isNonPersistentAcceptanceRequest } from "@/lib/acceptance-request";

export const runtime = "nodejs";
export const maxDuration = 300;

interface CommentInput {
  characterId: string;
  text: string;
  weight: number;
  userResonance: boolean;
}

interface DashScopeImageItem {
  image?: string;
}

interface DashScopeResponse {
  request_id?: string;
  code?: string;
  message?: string;
  output?: {
    choices?: Array<{
      message?: {
        content?: DashScopeImageItem[];
      };
    }>;
  };
  usage?: unknown;
}

interface SavedImage {
  storagePath: string;
  publicUrl: string;
  bytes: number;
  contentType: string;
}

interface PromptDirectorValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

interface PromptDirectorStep {
  label: "initial" | "repair";
  rawOutput: string;
  parsed: PromptDirectorBrief | null;
  validation: PromptDirectorValidation;
  meta: {
    model: string;
    finishReason: string | null;
    usage?: PromptDirectorResult["usage"];
    parseStatus: "ok" | "invalid-json";
  };
}

interface ImageGenerationAttempt {
  attempt: number;
  prompt: string;
  status: "success" | "error";
  error?: string;
}

interface HumanImageQualityReview {
  status: "passed" | "failed" | "error" | "not-required";
  model: string | null;
  confidence: number;
  humanPresent: boolean | null;
  peopleCount: number | null;
  issues: string[];
  repairInstruction: string;
  error?: string;
}

interface HumanImageQualityControl {
  policy: HumanPresencePolicy;
  regenerated: boolean;
  reviews: HumanImageQualityReview[];
}

class ImageGenerationPipelineError extends Error {
  constructor(
    error: unknown,
    readonly attemptLog: ImageGenerationAttempt[],
    readonly safetyRewrite: PromptDirectorResult | null
  ) {
    super(error instanceof Error ? error.message : String(error), { cause: error });
    this.name = "ImageGenerationPipelineError";
  }
}

const PROMPT_DIRECTOR_MAX_REPAIRS = 1;
const DEFAULT_IMAGE_SIZE = "1696*960";
const LANDSCAPE_FORMAT_CONSTRAINT =
  "Compose for a wide 16:9 horizontal canvas. Use the width intentionally with a clear focal subject, readable foreground-to-background depth, and meaningful negative space; avoid a square composition placed inside the wide frame.";

function getConfiguredImageSize(): string {
  const configured = process.env.IMAGE_SIZE?.trim();
  return configured && /^\d+\*\d+$/.test(configured) ? configured : DEFAULT_IMAGE_SIZE;
}

function getGenerationModelConfig() {
  return {
    promptDirectorModel: process.env.LLM_IMAGE_PROMPT_MODEL || process.env.LLM_MODEL || "mimo-v2.5-pro",
    imageModel: process.env.IMAGE_MODEL || "wan2.7-image",
    imageSize: getConfiguredImageSize(),
    promptDirectorMaxRepairs: PROMPT_DIRECTOR_MAX_REPAIRS,
    promptDirectorTemperature: 0.55,
    promptDirectorRepairTemperature: 0.35,
    promptDirectorMaxTokens: 5000,
    imageGenerationMaxAttempts: 2,
    humanImageQaEnabled: process.env.IMAGE_HUMAN_QA_ENABLED !== "false",
    humanImageQaModel: process.env.IMAGE_QA_MODEL || "qwen3-vl-plus",
    humanImageQaMaxRegenerations: 1,
    promptExtend: false,
    watermark: false,
    imageCount: 1,
  };
}

function appendLandscapeFormatConstraint(prompt: string): string {
  const cleaned = prompt.trim();
  return cleaned.includes(LANDSCAPE_FORMAT_CONSTRAINT)
    ? cleaned
    : `${cleaned} ${LANDSCAPE_FORMAT_CONSTRAINT}`;
}

function normalizeCommentWeight(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  return Math.max(0.5, Math.min(2.5, Math.round(value * 10) / 10));
}

function normalizeCommentWeights(value: unknown): Record<string, { resonance: boolean; weight: number }> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).map(([characterId, raw]) => {
      const item = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
      const resonance = Boolean(item.resonance);
      return [
        characterId,
        {
          resonance,
          weight: normalizeCommentWeight(item.weight ?? (resonance ? 1.8 : 1)),
        },
      ];
    })
  );
}

function normalizeComments(
  comments: unknown,
  commentWeights: Record<string, { resonance: boolean; weight: number }> = {}
): CommentInput[] {
  if (Array.isArray(comments)) {
    return comments
      .map((comment) => {
        if (
          comment &&
          typeof comment === "object" &&
          "characterId" in comment &&
          "text" in comment
        ) {
          const characterId = String(comment.characterId);
          const inlineWeight = "weight" in comment ? (comment as { weight?: unknown }).weight : undefined;
          const inlineResonance = "userResonance" in comment ? (comment as { userResonance?: unknown }).userResonance : undefined;
          const savedWeight = commentWeights[characterId];
          const userResonance = Boolean(inlineResonance ?? savedWeight?.resonance);
          return {
            characterId,
            text: String(comment.text),
            weight: normalizeCommentWeight(inlineWeight ?? savedWeight?.weight ?? (userResonance ? 1.8 : 1)),
            userResonance,
          };
        }
        return null;
      })
      .filter(Boolean) as CommentInput[];
  }

  if (comments && typeof comments === "object") {
    return Object.entries(comments).map(([characterId, text]) => ({
      characterId,
      text: String(text),
      weight: commentWeights[characterId]?.weight || 1,
      userResonance: Boolean(commentWeights[characterId]?.resonance),
    }));
  }

  return [];
}

function buildFallbackImagePrompt(
  comments: CommentInput[],
  presets: { style?: string; mood?: string; tone?: string },
  userNote?: string,
  musicAnalysis?: Record<string, unknown>,
  directorInput?: PromptDirectorInput,
  resolvedStyleDecision?: StyleDecision
): string {
  const styleDecision = resolvedStyleDecision || directorInput?.lockedStyleDecision || selectFallbackStyleDecision({
    musicProfile: directorInput?.musicProfile,
    musicAnalysis: directorInput?.musicAnalysis || musicAnalysis,
    comments: directorInput?.styleSelectionScope === "shared_music_only" ? [] : comments,
    userNote: directorInput?.styleSelectionScope === "shared_music_only" ? "" : userNote,
  });
  const sourceFragments = [...comments]
    .sort((a, b) => b.weight - a.weight)
    .map((comment) => comment.text.trim())
    .filter(Boolean)
    .join(" / ");
  const musicContext = musicAnalysis
    ? musicAnalysis.degraded === true
      ? [
          "approximate degraded signal",
          musicAnalysis.tempo,
          musicAnalysis.energy,
          musicAnalysis.brightness,
        ]
          .filter(Boolean)
          .map(String)
          .join(" / ")
      : [
          "rich analysis with low-weight semantic candidates",
          musicAnalysis.description,
          musicAnalysis.tempo,
          musicAnalysis.mood,
          musicAnalysis.energy,
          musicAnalysis.brightness,
          formatCompactMusicEvidence(musicAnalysis),
        ]
          .filter(Boolean)
          .map(String)
          .join(" / ")
    : "";

  return [
    "Create one distinctive visual concept with a clear focal subject. Do not default to a generic landscape.",
    directorInput?.coCreation
      ? `Treat these co-created fields as authoritative: ${directorInput.coCreation.visualBrief.fields
          .map((field) => `${field.field}=${Array.isArray(field.value) ? field.value.join(" / ") : field.value} [${field.status}]`)
          .join("; ")}.`
      : "",
    sourceFragments
      ? `Use the following source impressions as mandatory visual anchors: ${sourceFragments}.`
      : "",
    comments.some((comment) => comment.userResonance)
      ? `Give strongest visual priority to the user-resonant impressions from: ${comments.filter((comment) => comment.userResonance).map((comment) => comment.characterId).join(", ")}.`
      : "",
    userNote ? `Preserve this personal memory as the emotional core: ${userNote}.` : "",
    musicContext ? `Reflect these audio traits through composition and lighting: ${musicContext}.` : "",
    directorInput ? buildHumanPresenceInstruction(directorInput.humanPresence) : "",
    `Execute this visual medium explicitly: ${styleDecision.productionPrompt}`,
    styleDecision.adaptation ? `Adaptation: ${styleDecision.adaptation}` : "",
    styleDecision.secondaryTechnique ? `Secondary technique: ${styleDecision.secondaryTechnique}` : "",
    "Compose a concrete image with a clear subject, foreground, background, color, light, texture, and emotional tension.",
    "No text, no watermark, no logo.",
  ]
    .filter(Boolean)
    .join(" ");
}

function appendStyleNegativeConstraints(
  negativePrompt: string,
  styleDecision: StyleDecision
): string {
  return [...negativePrompt.split(","), ...styleDecision.avoid]
    .map((value) => value.trim())
    .filter(Boolean)
    .filter((value, index, list) => list.indexOf(value) === index)
    .join(", ");
}

function appendCoCreationConstraints(
  prompt: string,
  input: PromptDirectorInput,
  brief: PromptDirectorBrief | null
): string {
  const fields = input.coCreation?.visualBrief.fields || [];
  const visualBriefMappings = new Map(
    (brief?.visualBriefMappings || []).map((mapping) => [mapping.field, mapping])
  );
  const anchors = fields.filter(
    (field) => field.status === "confirmed" && field.field !== "mustAvoid"
  );
  const conflicts = fields.filter((field) => field.status === "conflicted");
  const userTranslations = brief?.userSourceMappings?.map(
    (mapping) => mapping.visualTranslation
  ).filter(Boolean) || [];
  const parts = [
    userTranslations.length
      ? `Primary personal visual anchors: ${userTranslations.join("; ")}.`
      : input.userNote
        ? ""
      : "",
    anchors.length
      ? `Non-negotiable co-creation anchors: ${anchors
          .map((field) => {
            const translation = visualBriefMappings.get(field.field)?.visualTranslation;
            return translation ? `${field.field}: ${translation}` : "";
          })
          .filter(Boolean)
          .join("; ")}.`
      : "",
    conflicts.length
      ? `Keep these tensions visibly unresolved: ${conflicts
          .map((field) => {
            const translation = visualBriefMappings.get(field.field)?.visualTranslation;
            return translation ? `${field.field}: ${translation}` : "";
          })
          .filter(Boolean)
          .join("; ")}.`
      : "",
  ].filter((part) => part && !part.endsWith(": ."));
  return parts.length ? `${prompt.trim()} ${parts.join(" ")}` : prompt.trim();
}

function appendVisualBriefNegativeConstraints(
  negativePrompt: string,
  input: PromptDirectorInput
): string {
  const mustAvoid = input.coCreation?.visualBrief.fields.find(
    (field) => field.field === "mustAvoid"
  );
  const values = mustAvoid
    ? Array.isArray(mustAvoid.value) ? mustAvoid.value : [mustAvoid.value]
    : [];
  return [...negativePrompt.split(","), ...values]
    .map((value) => value.trim())
    .filter(Boolean)
    .filter((value, index, list) => list.indexOf(value) === index)
    .join(", ");
}

function appendHumanPresenceNegativeConstraints(
  negativePrompt: string,
  policy: HumanPresencePolicy
): string {
  const humanSuppressionTerms = new Set([
    "people",
    "human figure",
    "face",
    "portrait",
    "silhouette",
    "character",
    "crowd",
  ]);
  const existing = negativePrompt
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .filter((value) => policy.mode === "none" || !humanSuppressionTerms.has(value.toLowerCase()));
  const required = buildHumanPresenceNegativePrompt(policy)
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  return [...new Set([...existing, ...required])].join(", ");
}

function appendVisualPresetPrompt(prompt: string, presets: Record<string, unknown>): string {
  const visualPreset = buildVisualPresetPrompt({
    style: typeof presets.style === "string" ? presets.style : undefined,
    mood: typeof presets.mood === "string" ? presets.mood : undefined,
    tone: typeof presets.tone === "string" ? presets.tone : undefined,
  });
  const selectedPrompts = [
    visualPreset.style !== "自动" ? visualPreset.stylePrompt : "",
    visualPreset.mood !== "自动" ? visualPreset.moodPrompt : "",
    visualPreset.tone !== "自动" ? visualPreset.tonePrompt : "",
  ].filter(Boolean);

  if (selectedPrompts.length === 0) {
    return prompt.trim();
  }

  return `${prompt.trim()} Render with these selected production constraints: ${selectedPrompts.join(" ")}`;
}

function cleanImagePrompt(prompt: string): string {
  const cleaned = prompt
    .replace(/^```[a-z]*\s*/i, "")
    .replace(/```$/i, "")
    .replace(/^["“]|["”]$/g, "")
    .trim();
  return cleaned === "……" ? "" : cleaned;
}

function parsePromptDirectorBrief(content: string): PromptDirectorBrief | null {
  const cleaned = content
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== "object") return null;
    if (Array.isArray(parsed.finalPrompt)) {
      return { ...parsed, ...splitPromptParts(parsed.finalPrompt) };
    }
    // Plain prompts have no sentence-level attribution.
    delete parsed.commentInfluence;
    return parsed;
  } catch {
    return null;
  }
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function hasStringItems(value: unknown): value is string[] {
  return Array.isArray(value) && value.some((item) => hasText(item));
}

function hasSourceMappings(value: unknown): value is PromptDirectorBrief["sourceMappings"] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item &&
        typeof item === "object" &&
        hasText((item as { characterId?: unknown }).characterId) &&
        hasText((item as { speaker?: unknown }).speaker) &&
        hasText((item as { visualTranslation?: unknown }).visualTranslation)
    )
  );
}

function hasWeightingRationale(value: unknown): value is NonNullable<PromptDirectorBrief["weightingRationale"]> {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item &&
        typeof item === "object" &&
        hasText((item as { characterId?: unknown }).characterId) &&
        typeof (item as { weight?: unknown }).weight === "number" &&
        hasText((item as { reason?: unknown }).reason) &&
        hasText((item as { visualImpact?: unknown }).visualImpact)
    )
  );
}

function hasVisualBriefMappings(value: unknown): value is NonNullable<PromptDirectorBrief["visualBriefMappings"]> {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item &&
        typeof item === "object" &&
        hasText((item as { field?: unknown }).field) &&
        hasText((item as { status?: unknown }).status) &&
        Array.isArray((item as { sourceIds?: unknown }).sourceIds) &&
        (item as { sourceIds: unknown[] }).sourceIds.every((sourceId) => hasText(sourceId)) &&
        ["primary", "supporting", "constraint"].includes(String((item as { priority?: unknown }).priority)) &&
        hasText((item as { visualTranslation?: unknown }).visualTranslation)
    )
  );
}

function hasUserSourceMappings(value: unknown): value is NonNullable<PromptDirectorBrief["userSourceMappings"]> {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item &&
        typeof item === "object" &&
        hasText((item as { sourceId?: unknown }).sourceId) &&
        ["primary", "constraint"].includes(String((item as { priority?: unknown }).priority)) &&
        hasText((item as { visualTranslation?: unknown }).visualTranslation)
    )
  );
}

function collectForbiddenIpTerms(input: PromptDirectorInput): string[] {
  const text = `${input.userNote} ${input.comments.map((comment) => comment.comment).join(" ")}`;
  const terms = [
    "植物大战僵尸",
    "Plants vs. Zombies",
    "猫和老鼠",
    "Tom and Jerry",
    "Tom & Jerry",
    "汤姆猫",
    "Tom Cat",
    "Tom the Cat",
  ];
  return terms.filter((term) => text.toLowerCase().includes(term.toLowerCase()));
}

function validateSceneContent(prompt: string, input: PromptDirectorInput): string[] {
  const errors: string[] = [];
  const forbiddenMetaTerms = ["music", "comment", "bpm", "musician", "analysis", "prompt"];
  const promptLower = prompt.toLowerCase();
  const usedMetaTerms = forbiddenMetaTerms.filter((term) =>
    new RegExp(`\\b${term}\\b`, "i").test(promptLower)
  );
  if (usedMetaTerms.length > 0) {
    errors.push(`finalPrompt contains forbidden meta terms: ${usedMetaTerms.join(", ")}`);
  }

  const forbiddenIpTerms = collectForbiddenIpTerms(input).filter((term) =>
    promptLower.includes(term.toLowerCase())
  );
  if (forbiddenIpTerms.length > 0) {
    errors.push(`finalPrompt contains forbidden IP terms: ${forbiddenIpTerms.join(", ")}`);
  }

  const forbiddenTextTerms = [
    "text",
    "letter",
    "caption",
    "handwriting",
    "sign",
    "subtitle",
    "logo",
    "watermark",
  ];
  const humanVisualTerms = [
    "person",
    "people",
    "human",
    "face",
    "portrait",
    "silhouette",
    "crowd",
    "character",
    "woman",
    "man",
    "girl",
    "boy",
    "child",
    "children",
    "dancer",
    "couple",
    "traveler",
    "knight",
    "soldier",
    "warrior",
  ];
  const usedTextTerms = forbiddenTextTerms.filter((term) =>
    new RegExp(`\\b${term}\\b`, "i").test(promptLower)
  );
  if (usedTextTerms.length > 0) {
    errors.push(`finalPrompt contains forbidden visible-text terms: ${usedTextTerms.join(", ")}`);
  }
  const usedHumanTerms = humanVisualTerms.filter((term) =>
    new RegExp(`\\b${term}\\b`, "i").test(promptLower)
  );
  if (/\b(?:lone|distant|small|standing|seated|human|female|male|obscured) figure\b/i.test(promptLower)) {
    usedHumanTerms.push("human figure");
  }
  if (input.humanPresence.mode === "none" && usedHumanTerms.length > 0) {
    errors.push(`finalPrompt introduces unauthorized human presence: ${usedHumanTerms.join(", ")}`);
  }
  if (input.humanPresence.mode !== "none" && usedHumanTerms.length === 0) {
    errors.push(`finalPrompt omits user-authorized ${input.humanPresence.mode} human presence`);
  }
  if (
    input.humanPresence.mode === "implied" &&
    /\b(?:close[- ]up|frontal portrait|detailed face|detailed hands)\b/i.test(promptLower)
  ) {
    errors.push("finalPrompt makes implied human presence too detailed");
  }
  return errors;
}

function validatePromptDirectorBrief(
  brief: PromptDirectorBrief | null,
  input: PromptDirectorInput,
  parseStatus: "ok" | "invalid-json"
): PromptDirectorValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (parseStatus === "invalid-json" || !brief) {
    return {
      ok: false,
      errors: ["JSON parse failed"],
      warnings,
    };
  }

  if (!hasText(brief.finalPrompt)) {
    errors.push("Missing finalPrompt");
  } else {
    const wordCount = countWords(brief.finalPrompt);
    if (wordCount < 60) {
      errors.push(`finalPrompt is too short: ${wordCount} words`);
    }
    if (wordCount > 170) {
      errors.push(`finalPrompt is too long: ${wordCount} words`);
    }

    errors.push(...validateSceneContent(brief.finalPrompt, input));
  }

  if (!hasText(brief.negativePrompt)) {
    errors.push("Missing negativePrompt");
  } else if (brief.negativePrompt.split(",").filter((item) => item.trim()).length < 3) {
    warnings.push("negativePrompt is short");
  } else {
    const negativePromptLower = brief.negativePrompt.toLowerCase();
    const requiredNegativeTerms = input.humanPresence.mode === "none"
      ? ["people", "face", "text", "logo", "watermark"]
      : ["deformed hands", "extra fingers", "malformed limbs", "text", "logo", "watermark"];
    const missingNegativeTerms = requiredNegativeTerms.filter(
      (term) => !negativePromptLower.includes(term)
    );
    if (missingNegativeTerms.length > 0) {
      errors.push(`negativePrompt is missing required terms: ${missingNegativeTerms.join(", ")}`);
    }
  }

  errors.push(...validateStyleExecution({
    decision: brief.styleDecision,
    finalPrompt: brief.finalPrompt || "",
    negativePrompt: brief.negativePrompt || "",
    lockedDecision: input.lockedStyleDecision,
  }));
  if (
    input.styleSelectionScope === "shared_music_only" &&
    !isMusicOnlyStyleDecision(brief.styleDecision)
  ) {
    errors.push("Shared experimental styleDecision must be derived from music evidence only");
  }

  if (!hasStringItems(brief.visualKeywords)) {
    errors.push("visualKeywords must contain at least one item");
  }
  if (!hasStringItems(brief.symbolicElements)) {
    errors.push("symbolicElements must contain at least one item");
  }
  if (!hasText(brief.visualDomain)) {
    errors.push("Missing visualDomain");
  }
  if (!hasText(brief.noveltyStrategy)) {
    errors.push("Missing noveltyStrategy");
  }
  if (hasText(input.userNote) && !hasText(brief.userNoteTrace)) {
    errors.push("Missing userNoteTrace for provided userNote");
  } else if (hasText(input.userNote) && brief.userNoteTrace.trim().toLowerCase() === "none") {
    errors.push("userNoteTrace cannot be none when userNote is provided");
  }
  if (!hasText(input.userNote) && hasText(brief.userNoteTrace) && brief.userNoteTrace !== "none") {
    warnings.push("userNoteTrace should be none when userNote is empty");
  }
  if (input.generationRole === "direct_baseline") {
    if (!Array.isArray(brief.sourceMappings) || brief.sourceMappings.length > 0) {
      errors.push("Direct baseline sourceMappings must be empty");
    }
  } else if (!hasSourceMappings(brief.sourceMappings)) {
    errors.push("sourceMappings must contain characterId, speaker, and visualTranslation");
  } else {
    const mappingIds = brief.sourceMappings.map((mapping) => mapping.characterId);
    const mappedIds = new Set(mappingIds);
    const missingIds = input.comments
      .map((comment) => comment.characterId)
      .filter((characterId) => !mappedIds.has(characterId));
    const extraIds = brief.sourceMappings
      .map((mapping) => mapping.characterId)
      .filter((characterId) => !input.comments.some((comment) => comment.characterId === characterId));
    const duplicateIds = mappingIds.filter(
      (characterId, index) => mappingIds.indexOf(characterId) !== index
    );

    if (missingIds.length > 0) {
      errors.push(`sourceMappings missing characterIds: ${missingIds.join(", ")}`);
    }
    if (extraIds.length > 0) {
      errors.push(`sourceMappings contains unknown characterIds: ${extraIds.join(", ")}`);
    }
    if (duplicateIds.length > 0) {
      errors.push(`sourceMappings contains duplicate characterIds: ${duplicateIds.join(", ")}`);
    }
  }
  if (input.generationRole !== "direct_baseline" && input.comments.length > 0) {
    if (!hasWeightingRationale(brief.weightingRationale)) {
      errors.push("weightingRationale must trace every comment weight");
    } else {
      const rationaleIds = brief.weightingRationale.map((item) => item.characterId);
      const expectedIds = input.comments.map((comment) => comment.characterId);
      const duplicateIds = rationaleIds.filter((characterId, index) => rationaleIds.indexOf(characterId) !== index);
      const missingIds = expectedIds.filter((characterId) => !rationaleIds.includes(characterId));
      const extraIds = rationaleIds.filter((characterId) => !expectedIds.includes(characterId));
      const changedWeights = input.comments
        .filter((comment) => brief.weightingRationale?.find((item) => item.characterId === comment.characterId)?.weight !== comment.weight)
        .map((comment) => comment.characterId);
      if (duplicateIds.length > 0) errors.push(`weightingRationale contains duplicate characterIds: ${duplicateIds.join(", ")}`);
      if (missingIds.length > 0) errors.push(`weightingRationale missing characterIds: ${missingIds.join(", ")}`);
      if (extraIds.length > 0) errors.push(`weightingRationale contains unknown characterIds: ${extraIds.join(", ")}`);
      if (changedWeights.length > 0) errors.push(`weightingRationale changed weights for: ${changedWeights.join(", ")}`);
    }
  }
  if (!hasStringItems(brief.mustInclude)) {
    errors.push("mustInclude must contain at least one item");
  }

  if (input.coCreation) {
    const expectedUserSourceIds = getPromptDirectorUserSourceIds(input.coCreation);
    if (!hasUserSourceMappings(brief.userSourceMappings)) {
      errors.push("userSourceMappings must trace every user message");
    } else {
      const mappedUserSourceIds = brief.userSourceMappings.map((mapping) => mapping.sourceId);
      const duplicateUserSources = mappedUserSourceIds.filter(
        (sourceId, index) => mappedUserSourceIds.indexOf(sourceId) !== index
      );
      const missingUserSources = expectedUserSourceIds.filter(
        (sourceId) => !mappedUserSourceIds.includes(sourceId)
      );
      const extraUserSources = mappedUserSourceIds.filter(
        (sourceId) => !expectedUserSourceIds.includes(sourceId)
      );
      if (duplicateUserSources.length) errors.push(`userSourceMappings contains duplicate sources: ${duplicateUserSources.join(", ")}`);
      if (missingUserSources.length) errors.push(`userSourceMappings missing sources: ${missingUserSources.join(", ")}`);
      if (extraUserSources.length) errors.push(`userSourceMappings contains unknown sources: ${extraUserSources.join(", ")}`);
    }

    const expectedFields = input.coCreation.visualBrief.fields;
    if (!hasVisualBriefMappings(brief.visualBriefMappings)) {
      errors.push("visualBriefMappings must trace every present VisualBrief field");
    } else {
      const mappings = brief.visualBriefMappings;
      const mappingFields = mappings.map((mapping) => mapping.field);
      const duplicateFields = mappingFields.filter(
        (field, index) => mappingFields.indexOf(field) !== index
      );
      const missingFields = expectedFields
        .map((field) => field.field)
        .filter((field) => !mappingFields.includes(field));
      const extraFields = mappingFields.filter(
        (field) => !expectedFields.some((expected) => expected.field === field)
      );
      if (duplicateFields.length) errors.push(`visualBriefMappings contains duplicate fields: ${duplicateFields.join(", ")}`);
      if (missingFields.length) errors.push(`visualBriefMappings missing fields: ${missingFields.join(", ")}`);
      if (extraFields.length) errors.push(`visualBriefMappings contains unknown fields: ${extraFields.join(", ")}`);

      for (const expected of expectedFields) {
        const mapping = mappings.find((item) => item.field === expected.field);
        if (!mapping) continue;
        if (mapping.status !== expected.status) {
          errors.push(`visualBriefMappings changed status for ${expected.field}`);
        }
        const expectedSources = [...expected.sourceIds].sort();
        const mappedSources = [...mapping.sourceIds].sort();
        if (JSON.stringify(expectedSources) !== JSON.stringify(mappedSources)) {
          errors.push(`visualBriefMappings changed sourceIds for ${expected.field}`);
        }
        if (
          expected.status === "confirmed" &&
          !["mustInclude", "mustAvoid"].includes(expected.field) &&
          mapping.priority !== "primary"
        ) {
          errors.push(`confirmed VisualBrief field must be primary: ${expected.field}`);
        }
        if (["mustInclude", "mustAvoid"].includes(expected.field) && mapping.priority !== "constraint") {
          errors.push(`VisualBrief constraint field must use constraint priority: ${expected.field}`);
        }
      }
    }
  }

  if (!hasText(brief.coreEmotion) || countWords(brief.coreEmotion) < 2) {
    warnings.push("coreEmotion is very short");
  }
  if (!hasText(brief.scene) || /abstract|feeling|emotion|mood/i.test(brief.scene)) {
    warnings.push("scene may be too abstract");
  }
  if (!hasText(brief.visualSubject) || /abstract|feeling|emotion|mood/i.test(brief.visualSubject)) {
    warnings.push("visualSubject may be too abstract");
  }
  if (
    hasText(brief.finalPrompt) &&
    input.visualPreset.style !== "自动" &&
    !brief.finalPrompt.toLowerCase().includes(input.visualPreset.style.toLowerCase())
  ) {
    warnings.push("finalPrompt may not clearly reflect visual preset style");
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
  };
}

function buildPromptDirectorStep(
  result: PromptDirectorResult,
  input: PromptDirectorInput,
  label: PromptDirectorStep["label"]
): PromptDirectorStep {
  const rawParsed = parsePromptDirectorBrief(result.content);
  const parsed = rawParsed
    ? applyLockedStyleDecision(rawParsed, input.lockedStyleDecision)
    : null;
  const parseStatus = parsed ? "ok" : "invalid-json";

  return {
    label,
    rawOutput: result.content,
    parsed,
    validation: validatePromptDirectorBrief(parsed, input, parseStatus),
    meta: {
      model: result.model,
      finishReason: result.finishReason,
      usage: result.usage,
      parseStatus,
    },
  };
}

async function runPromptDirectorLoop(
  instruction: string,
  input: PromptDirectorInput
): Promise<{
  finalStep: PromptDirectorStep;
  attempts: PromptDirectorStep[];
  repairSteps: PromptDirectorStep[];
  timings: Record<string, number>;
}> {
  const timings: Record<string, number> = {};
  const attempts: PromptDirectorStep[] = [];

  const promptStartedAt = Date.now();
  const promptDirector = await callPromptDirector(instruction);
  timings.promptRewriteMs = Date.now() - promptStartedAt;

  attempts.push(buildPromptDirectorStep(promptDirector, input, "initial"));

  for (let repairIndex = 0; repairIndex < PROMPT_DIRECTOR_MAX_REPAIRS; repairIndex += 1) {
    const latestStep = attempts[attempts.length - 1];
    if (latestStep.validation.ok) break;
    if (!latestStep.rawOutput.trim() && latestStep.meta.finishReason === "length") break;

    const repairStartedAt = Date.now();
    const repairInstruction = buildPromptDirectorRepairInstruction({
      originalInput: input,
      previousRawOutput: latestStep.rawOutput,
      parsedBrief: latestStep.parsed,
      validationErrors: latestStep.validation.errors,
      validationWarnings: latestStep.validation.warnings,
      attempt: repairIndex + 1,
    });
    const promptDirectorRepair = await callPromptDirectorRepair(repairInstruction);
    timings[`promptRepair${repairIndex + 1}Ms`] = Date.now() - repairStartedAt;
    attempts.push(buildPromptDirectorStep(promptDirectorRepair, input, "repair"));
  }

  const repairSteps = attempts.filter((attempt) => attempt.label === "repair");

  return {
    finalStep: attempts[attempts.length - 1],
    attempts,
    repairSteps,
    timings,
  };
}

async function saveGeneratedImage(imageUrl: string, runId: string): Promise<SavedImage> {
  return persistGeneratedImage(imageUrl, runId);
}

async function writeGenerationRunLog(runId: string, log: unknown) {
  if (usesSupabaseDatabase()) {
    return `database:generation_runs/${runId}`;
  }
  const directory = path.join(process.cwd(), "logs", "generation-runs");
  const localPath = path.join(directory, `${runId}.json`);

  await mkdir(directory, { recursive: true });
  await writeFile(localPath, `${JSON.stringify(log, null, 2)}\n`, "utf8");

  return localPath;
}

async function generateImageWithDashScope(prompt: string, negativePrompt?: string) {
  const apiKey = process.env.DASHSCOPE_API_KEY;
  const endpoint =
    process.env.IMAGE_API_BASE_URL ||
    "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation";
  const model = process.env.IMAGE_MODEL || "wan2.7-image";
  const imageSize = getConfiguredImageSize();

  if (!apiKey) {
    throw new Error("DASHSCOPE_API_KEY is not configured");
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      input: {
        messages: [
          {
            role: "user",
            content: [{ text: prompt }],
          },
        ],
      },
      parameters: {
        prompt_extend: false,
        watermark: false,
        n: 1,
        size: imageSize,
        negative_prompt:
          negativePrompt ||
          "text, watermark, logo, signature, blurry, low quality, distorted anatomy, extra limbs",
      },
    }),
  });

  const data = (await response.json()) as DashScopeResponse;

  if (!response.ok) {
    throw new Error(data.message || data.code || `DashScope image API failed: ${response.status}`);
  }

  const imageUrl = data.output?.choices?.[0]?.message?.content?.find(
    (item) => typeof item.image === "string"
  )?.image;

  if (!imageUrl) {
    throw new Error("DashScope image API returned no image URL");
  }

  return {
    remoteImageUrl: imageUrl,
    provider: "dashscope",
    model,
    imageSize,
    requestId: data.request_id,
    usage: data.usage,
  };
}

async function generateImageWithRetry(
  prompt: string,
  negativePrompt?: string,
  styleDecision?: StyleDecision,
  humanPresencePolicy?: HumanPresencePolicy
) {
  let lastError: unknown;
  let currentPrompt = sanitizeImagePromptForProvider(prompt);
  let safetyRewrite: PromptDirectorResult | null = null;
  const attemptLog: ImageGenerationAttempt[] = [];

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const result = await generateImageWithDashScope(currentPrompt, negativePrompt);
      attemptLog.push({
        attempt,
        prompt: currentPrompt,
        status: "success",
      });
      return {
        result,
        attempts: attempt,
        attemptLog,
        finalPrompt: currentPrompt,
        safetyRewrite,
      };
    } catch (error) {
      lastError = error;
      attemptLog.push({
        attempt,
        prompt: currentPrompt,
        status: "error",
        error: error instanceof Error ? error.message : String(error),
      });

      if (attempt < 2 && isIpInfringementError(error)) {
        try {
          safetyRewrite = await callImagePromptSafetyRewrite(
            currentPrompt,
            humanPresencePolicy?.mode || "none"
          );
          const rewrittenPrompt = sanitizeImagePromptForProvider(
            cleanImagePrompt(safetyRewrite.content)
          );
          if (!rewrittenPrompt) {
            throw new Error("Image prompt safety rewrite returned empty content");
          }
          currentPrompt = appendLandscapeFormatConstraint(
            styleDecision
              ? `${rewrittenPrompt} Preserve this exact production medium: ${styleDecision.productionPrompt}`
              : rewrittenPrompt
          );
          continue;
        } catch (rewriteError) {
          throw new ImageGenerationPipelineError(
            rewriteError,
            attemptLog,
            safetyRewrite
          );
        }
      }

      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new ImageGenerationPipelineError(lastError, attemptLog, safetyRewrite);
}

function parseJsonObject(content: string): Record<string, unknown> | null {
  const cleaned = content
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      const parsed = JSON.parse(match[0]);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : null;
    } catch {
      return null;
    }
  }
}

async function inspectGeneratedHumanImage(
  imageUrl: string,
  policy: HumanPresencePolicy
): Promise<HumanImageQualityReview> {
  const model = process.env.IMAGE_QA_MODEL || "qwen3-vl-plus";
  if (process.env.IMAGE_HUMAN_QA_ENABLED === "false") {
    return {
      status: "not-required",
      model,
      confidence: 0,
      humanPresent: null,
      peopleCount: null,
      issues: [],
      repairInstruction: "",
    };
  }
  const apiKey = process.env.DASHSCOPE_API_KEY;
  if (!apiKey) {
    return {
      status: "error",
      model,
      confidence: 0,
      humanPresent: null,
      peopleCount: null,
      issues: [],
      repairInstruction: "",
      error: "DASHSCOPE_API_KEY is not configured",
    };
  }

  try {
    const response = await fetch(
      process.env.IMAGE_QA_API_BASE_URL ||
        "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 700,
          messages: [
            {
              role: "system",
              content: "You are a conservative image quality inspector. Report only obvious, visible defects. Artistic stylization is not a defect. Return JSON only.",
            },
            {
              role: "user",
              content: [
                {
                  type: "image_url",
                  image_url: { url: imageUrl, detail: "high" },
                },
                {
                  type: "text",
                  text: `Inspect the generated artwork against this human-presence policy:\n${JSON.stringify(policy)}\n\nCheck: (1) the authorized human presence exists, (2) people count is compatible with the policy, (3) no obvious malformed face, hands, fingers, limbs, duplicate body, disconnected anatomy, or impossible pose is visible, and (4) implied-mode figures remain distant or obscured. Ignore minor painterly ambiguity. Return exactly: {"passed":true,"confidence":0.0,"humanPresent":true,"peopleCount":1,"issues":[],"repairInstruction":""}. Set passed=false only for a clear policy violation or obvious anatomy defect.`,
                },
              ],
            },
          ],
        }),
      }
    );
    const data = await response.json() as {
      error?: { message?: string };
      choices?: Array<{ message?: { content?: string } }>;
    };
    if (!response.ok) {
      throw new Error(data.error?.message || `Image QA API failed: ${response.status}`);
    }
    const parsed = parseJsonObject(data.choices?.[0]?.message?.content || "");
    if (!parsed) throw new Error("Image QA returned invalid JSON");
    const passed = parsed.passed === true;
    const confidence = typeof parsed.confidence === "number"
      ? Math.max(0, Math.min(1, parsed.confidence))
      : 0;
    return {
      status: passed ? "passed" : "failed",
      model,
      confidence,
      humanPresent: typeof parsed.humanPresent === "boolean" ? parsed.humanPresent : null,
      peopleCount: typeof parsed.peopleCount === "number" ? parsed.peopleCount : null,
      issues: Array.isArray(parsed.issues)
        ? parsed.issues.filter((item): item is string => typeof item === "string").slice(0, 8)
        : [],
      repairInstruction: typeof parsed.repairInstruction === "string"
        ? parsed.repairInstruction.trim()
        : "",
    };
  } catch (error) {
    return {
      status: "error",
      model,
      confidence: 0,
      humanPresent: null,
      peopleCount: null,
      issues: [],
      repairInstruction: "",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function generateImageWithHumanQualityControl(
  prompt: string,
  negativePrompt: string,
  policy: HumanPresencePolicy,
  styleDecision?: StyleDecision
) {
  const initial = await generateImageWithRetry(
    prompt,
    negativePrompt,
    styleDecision,
    policy
  );
  const qualityControl: HumanImageQualityControl = {
    policy,
    regenerated: false,
    reviews: [],
  };
  if (policy.mode === "none") {
    qualityControl.reviews.push({
      status: "not-required",
      model: null,
      confidence: 0,
      humanPresent: null,
      peopleCount: null,
      issues: [],
      repairInstruction: "",
    });
    return { ...initial, qualityControl };
  }

  const initialReview = await inspectGeneratedHumanImage(initial.result.remoteImageUrl, policy);
  qualityControl.reviews.push(initialReview);
  if (initialReview.status !== "failed" || initialReview.confidence < 0.72) {
    return { ...initial, qualityControl };
  }

  const repairConstraint = initialReview.repairInstruction ||
    "Correct the human anatomy and preserve the exact requested people count. Use a calmer, more stable pose, keep hands visually simple, and move the camera slightly farther away without changing the scene, palette, or emotional meaning.";
  const repaired = await generateImageWithRetry(
    `${prompt} Human-figure quality correction: ${repairConstraint}`,
    negativePrompt,
    styleDecision,
    policy
  );
  qualityControl.regenerated = true;
  qualityControl.reviews.push(
    await inspectGeneratedHumanImage(repaired.result.remoteImageUrl, policy)
  );

  return {
    ...repaired,
    attempts: initial.attempts + repaired.attempts,
    attemptLog: [...initial.attemptLog, ...repaired.attemptLog],
    safetyRewrite: repaired.safetyRewrite || initial.safetyRewrite,
    qualityControl,
  };
}

function isIpInfringementError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /IP infringement|intellectual property|suspected.*infringement/i.test(message);
}

function parseMusicProfile(value: unknown): MusicProfile | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const profile = value as Partial<MusicProfile>;
  if (
    profile.schemaVersion !== "2.0.0" ||
    typeof profile.id !== "string" ||
    !profile.audio ||
    !profile.rhythm ||
    !profile.tonality ||
    !profile.dynamics ||
    !profile.timbre ||
    !Array.isArray(profile.sections) ||
    !profile.semantics ||
    !Array.isArray(profile.warnings)
  ) {
    return null;
  }
  return profile as MusicProfile;
}

function validateCoCreationContext(input: {
  conversationState: ConversationState;
  visualBrief: VisualBrief;
  musicProfile: MusicProfile | null;
}) {
  const { conversationState, visualBrief, musicProfile } = input;
  if (
    visualBrief.conversationId !== conversationState.id ||
    visualBrief.musicProfileId !== conversationState.musicProfileId
  ) {
    throw new Error("VisualBrief does not belong to this conversation");
  }
  if (
    !conversationState.visualBriefRef ||
    conversationState.visualBriefRef.id !== visualBrief.id ||
    conversationState.visualBriefRef.version !== visualBrief.version
  ) {
    throw new Error("VisualBrief version is stale");
  }
  if (musicProfile && musicProfile.id !== conversationState.musicProfileId) {
    throw new Error("MusicProfile does not belong to this conversation");
  }

  assertCoCreationGenerationReady({ conversationState, visualBrief });

  const messageIds = new Set(conversationState.messages.map((message) => message.id));
  for (const [field, value] of Object.entries(visualBrief.fields)) {
    for (const source of value.sources) {
      if (!hasText(source.id) || !hasText(source.kind) || !hasText(source.sourceId)) {
        throw new Error(`VisualBrief source is malformed: ${field}`);
      }
      if (
        ["user-message", "musician-message", "guide-message", "facilitator-subtitle"].includes(source.kind) &&
        !messageIds.has(source.sourceId)
      ) {
        throw new Error(`VisualBrief source does not resolve: ${field}`);
      }
      if (source.kind === "music-analysis" && source.sourceId !== conversationState.musicProfileId) {
        throw new Error(`VisualBrief music source does not resolve: ${field}`);
      }
    }
  }
}

export async function POST(request: NextRequest) {
  const runId = randomUUID();
  const startedAt = new Date();
  const timings: Record<string, number> = {};
  let baselineTrialId = "";
  let primaryCoCreatedTrialId = "";
  const skipPersistence = isNonPersistentAcceptanceRequest(request);

  try {
    const body = await request.json();
    const comments = body.comments;
    let presets = body.presets;
    let musicAnalysis = body.musicAnalysis;
    const generationRole: GenerationRole = isGenerationRole(body.generationRole)
      ? body.generationRole
      : "co_created";
    const trialId = typeof body.trialId === "string" ? body.trialId.trim() : "";
    baselineTrialId = generationRole === "direct_baseline" && !skipPersistence ? trialId : "";
    let effectiveUserNote = typeof body.userNote === "string" ? body.userNote : "";
    const commentWeights = normalizeCommentWeights(body.commentWeights);
    const promptOverride =
      typeof body.promptOverride === "string" && body.promptOverride.trim()
        ? cleanImagePrompt(body.promptOverride)
        : "";
    const negativePromptOverride =
      typeof body.negativePrompt === "string" && body.negativePrompt.trim()
        ? body.negativePrompt.trim()
        : "";
    const sessionId =
      typeof body.sessionId === "string" && body.sessionId.trim()
        ? body.sessionId.trim()
        : runId;
    let condition: InteractiveCondition = isInteractiveCondition(body.condition)
      ? body.condition
      : "multi_agent";
    let selectedCharacters: string[] = Array.isArray(body.selectedCharacters)
      ? body.selectedCharacters.filter((characterId: unknown): characterId is string => typeof characterId === "string")
      : [];
    let normalizedComments = normalizeComments(comments, commentWeights);
    const hasCoCreationPayload = generationRole === "co_created" && (
      body.visualBrief !== undefined || body.conversationState !== undefined
    );
    let conversationState: ConversationState | null = null;
    let visualBrief: VisualBrief | null = null;
    let commentFeedback: ReturnType<typeof resolveCommentFeedback> | undefined;
    let musicProfile: MusicProfile | null = null;
    let lockedStyleDecision: StyleDecision | null = null;

    if (generationRole === "direct_baseline") {
      if (!trialId) return Response.json({ error: "Direct baseline requires trialId" }, { status: 400 });
      if (promptOverride || negativePromptOverride) {
        return Response.json({ error: "Direct baseline does not accept prompt overrides" }, { status: 400 });
      }
      if (skipPersistence) {
        musicProfile = parseMusicProfile(body.musicProfile);
        if (!musicProfile) {
          return Response.json({ error: "Acceptance baseline requires MusicProfile" }, { status: 400 });
        }
        musicAnalysis = body.musicAnalysis && typeof body.musicAnalysis === "object"
          ? body.musicAnalysis
          : {};
        presets = {};
      } else {
        const trial = await getStudyTrial(trialId);
        if (!trial) return Response.json({ error: "Trial not found" }, { status: 404 });
        lockedStyleDecision = await getStudyTrialStyleDecision(trialId);
        condition = trial.condition;
        const authoritativeAudio = await getAudioAnalysisForTrial(trialId);
        musicProfile = parseMusicProfile(authoritativeAudio?.musicProfile);
        if (!musicProfile || musicProfile.id !== trial.musicProfileId) {
          return Response.json({ error: "Direct baseline requires stored trial audio analysis" }, { status: 409 });
        }
        musicAnalysis = authoritativeAudio?.compatibilityAnalysis || {};
        presets = {};
        const baselineLease = typeof body.baselineLease === "string" ? body.baselineLease : "";
        if (!await consumeBaselineJobLease(trialId, baselineLease)) {
          return Response.json({ error: "Direct baseline job was already claimed or completed" }, { status: 409 });
        }
      }
      effectiveUserNote = "";
      normalizedComments = [];
      selectedCharacters = [];
    } else if (hasCoCreationPayload) {
      try {
        conversationState = parseConversationState(body.conversationState);
      } catch (error) {
        return Response.json(
          { error: error instanceof Error ? error.message : "Invalid ConversationState" },
          { status: 400 }
        );
      }
      visualBrief = parseVisualBrief(body.visualBrief);
      if (!visualBrief) return Response.json({ error: "Invalid VisualBrief" }, { status: 400 });
      if (body.musicProfile !== null && body.musicProfile !== undefined) {
        musicProfile = parseMusicProfile(body.musicProfile);
        if (!musicProfile) return Response.json({ error: "Invalid MusicProfile" }, { status: 400 });
      }
      try {
        validateCoCreationContext({ conversationState, visualBrief, musicProfile });
      } catch (error) {
        return Response.json(
          { error: error instanceof Error ? error.message : "Invalid co-creation context" },
          { status: 409 }
        );
      }
      if (trialId && !skipPersistence) {
        const trial = await getStudyTrial(trialId);
        if (
          !trial ||
          conversationState.trialId !== trialId ||
          trial.condition !== conversationState.condition ||
          trial.musicProfileId !== conversationState.musicProfileId
        ) {
          return Response.json({ error: "Trial context does not match the co-created generation" }, { status: 409 });
        }
        const authoritativeAudio = await getAudioAnalysisForTrial(trialId);
        const authoritativeProfile = parseMusicProfile(authoritativeAudio?.musicProfile);
        if (!authoritativeProfile || authoritativeProfile.id !== trial.musicProfileId) {
          return Response.json({ error: "Co-created generation requires stored trial audio analysis" }, { status: 409 });
        }
        musicProfile = authoritativeProfile;
        musicAnalysis = authoritativeAudio?.compatibilityAnalysis || {};
        presets = {};
        if (!trial.coCreatedRunId) {
          primaryCoCreatedTrialId = trialId;
          await updateStudyTrial({ id: trialId, status: "generating" });
        }
        lockedStyleDecision = await getStudyTrialStyleDecision(trialId);
      }

      selectedCharacters = [...conversationState.selectedMusicianIds];
      condition = conversationState.condition;
      commentFeedback = resolveCommentFeedback(conversationState, body.commentReactions);
      const latestMusicianMessages = commentFeedback.latest;
      normalizedComments = selectedCharacters
        .filter((characterId) => latestMusicianMessages.has(characterId))
        .map((characterId) => ({
          characterId,
          text: latestMusicianMessages.get(characterId)!,
          weight: 1,
          userResonance: false,
        }));
      effectiveUserNote = conversationState.messages
        .filter((message) => message.role === "user")
        .map((message) => message.content)
        .join("\n");
    }

    if (promptOverride) {
      const preparedOverrideImagePrompt = appendLandscapeFormatConstraint(promptOverride);
      const overrideHumanPresence = inferHumanPresencePolicy({
        generationRole: "co_created",
        userNote: promptOverride,
      });
      const overrideNegativePrompt = appendHumanPresenceNegativeConstraints(
        negativePromptOverride || buildHumanPresenceNegativePrompt(overrideHumanPresence),
        overrideHumanPresence
      );
      const imageStartedAt = Date.now();
      const imageAttempt = await generateImageWithHumanQualityControl(
        preparedOverrideImagePrompt,
        overrideNegativePrompt,
        overrideHumanPresence
      );
      const overrideImagePrompt = imageAttempt.finalPrompt;
      const imageResult = imageAttempt.result;
      timings.imageGenerationAttempts = imageAttempt.attempts;
      timings.imageGenerationMs = Date.now() - imageStartedAt;

      const saveStartedAt = Date.now();
      const savedImage = await saveGeneratedImage(imageResult.remoteImageUrl, runId);
      timings.imageDownloadMs = Date.now() - saveStartedAt;
      timings.totalMs = Date.now() - startedAt.getTime();

      const runLog = {
        runId,
        createdAt: startedAt.toISOString(),
        completedAt: new Date().toISOString(),
        status: "success",
        input: {
          musicAnalysis,
          musicProfile,
          visualBrief,
          conversationState,
          comments: normalizedComments,
          commentWeights,
          presets,
          userNote: effectiveUserNote,
          promptOverride: true,
          humanPresence: overrideHumanPresence,
        },
        prompt: {
          source: "prompt-override",
          preparedImagePrompt: preparedOverrideImagePrompt,
          finalImagePrompt: overrideImagePrompt,
          negativePrompt: overrideNegativePrompt,
          safetyRewrite: imageAttempt.safetyRewrite,
          humanQualityControl: imageAttempt.qualityControl,
        },
        image: {
          attempts: imageAttempt.attemptLog,
          provider: imageResult.provider,
          model: imageResult.model,
          imageSize: imageResult.imageSize,
          requestId: imageResult.requestId,
          usage: imageResult.usage,
          remoteUrl: imageResult.remoteImageUrl,
          localUrl: savedImage.publicUrl,
          storagePath: savedImage.storagePath,
          bytes: savedImage.bytes,
          contentType: savedImage.contentType,
        },
        timings,
      };
      const logPath = await writeGenerationRunLog(runId, runLog);
      if (!skipPersistence) await insertGenerationRun({
        id: runId,
        sessionId,
        trialId,
        generationRole,
        condition,
        createdAt: startedAt.toISOString(),
        selectedCharacters,
        presets,
        userNote: effectiveUserNote,
        musicAnalysis,
        musicProfile,
        conversationState,
        visualBrief,
        musicianComments: normalizedComments,
        promptDirector: null,
        finalImagePrompt: overrideImagePrompt,
        negativePrompt: overrideNegativePrompt,
        imageUrl: savedImage.publicUrl,
        remoteImageUrl: imageResult.remoteImageUrl,
        imageProvider: imageResult.provider,
        imageModel: imageResult.model,
        imageSize: imageResult.imageSize,
        imageRequestId: imageResult.requestId || "",
        timings,
        modelConfig: getGenerationModelConfig(),
        runLog,
        logPath,
      });

      if (trialId && !skipPersistence) {
        if (generationRole === "direct_baseline") {
          await completeBaselineJob(trialId, runId);
        } else if (primaryCoCreatedTrialId) {
          await updateStudyTrial({ id: trialId, coCreatedRunId: runId, status: "evaluating" });
        }
      }

      return Response.json({
        runId,
        trialId,
        generationRole,
        sessionId,
        imageUrl: savedImage.publicUrl,
        remoteImageUrl: imageResult.remoteImageUrl,
        prompt: overrideImagePrompt,
        negativePrompt: overrideNegativePrompt,
        promptSource: "prompt-override",
        promptDirector: null,
        presets,
        provider: imageResult.provider,
        model: imageResult.model,
        imageSize: imageResult.imageSize,
        requestId: imageResult.requestId,
        usage: imageResult.usage,
        promptSafetyRewrite: imageAttempt.safetyRewrite,
        humanPresence: overrideHumanPresence,
        humanQualityControl: imageAttempt.qualityControl,
        logPath,
        logRef: logPath,
        timings,
      });
    }

    if (generationRole === "co_created" && normalizedComments.length === 0 && !conversationState) {
      return Response.json({ error: "Comments required" }, { status: 400 });
    }

    let musicStyleMatch = musicProfile?.interpretation;
    if (musicProfile && !isMusicOnlyStyleDecision(lockedStyleDecision)) {
      if (!musicStyleMatch || !isMusicOnlyStyleDecision(musicStyleMatch.decision)) {
        musicStyleMatch = await curateMusic(musicProfile);
      }
      if (trialId && !skipPersistence && !isMusicOnlyStyleDecision(lockedStyleDecision)) {
        lockedStyleDecision = await setStudyTrialMusicOnlyStyleDecision(
          trialId,
          musicStyleMatch.decision
        );
      } else if (!isMusicOnlyStyleDecision(lockedStyleDecision)) {
        lockedStyleDecision = musicStyleMatch.decision;
      }
    }

    const promptDirectorInput = buildPromptDirectorInput(
      characters,
      normalizedComments,
      presets || {},
      effectiveUserNote,
      musicAnalysis,
      {
        musicProfile, visualBrief, conversationState,
        rejectedCommentIds: commentFeedback?.rejected,
        likedComments: commentFeedback?.liked,
      },
      generationRole,
      {
        selectionScope: isMusicOnlyStyleDecision(lockedStyleDecision)
          ? "shared_music_only"
          : "all_sources",
        lockedStyleDecision,
      }
    );
    const promptDirectorInstruction = buildPromptDirectorInstruction(promptDirectorInput);

    const promptDirectorLoop = await runPromptDirectorLoop(
      promptDirectorInstruction,
      promptDirectorInput
    );
    Object.assign(timings, promptDirectorLoop.timings);

    const initialDirectorStep = promptDirectorLoop.attempts[0];
    const repairDirectorSteps = promptDirectorLoop.repairSteps;
    const repairDirectorStep = repairDirectorSteps[repairDirectorSteps.length - 1];
    const finalDirectorStep = promptDirectorLoop.finalStep;
    let promptSource: "prompt-director" | "prompt-director-repaired" | "deterministic-fallback" =
      finalDirectorStep.validation.ok && finalDirectorStep.label === "repair"
        ? "prompt-director-repaired"
        : "prompt-director";

    if (!finalDirectorStep.validation.ok) {
      promptSource = "deterministic-fallback";
    }

    const promptBrief = finalDirectorStep.validation.ok ? finalDirectorStep.parsed : null;
    const resolvedStyleDecision = promptBrief?.styleDecision || lockedStyleDecision || selectFallbackStyleDecision({
      musicProfile: promptDirectorInput.musicProfile,
      musicAnalysis: promptDirectorInput.musicAnalysis,
    });
    const cleanedPrompt = cleanImagePrompt(promptBrief?.finalPrompt || "");
    if (!cleanedPrompt) {
      promptSource = "deterministic-fallback";
    }
    const baseImagePrompt =
      cleanedPrompt ||
      buildFallbackImagePrompt(
        normalizedComments,
        presets || {},
        effectiveUserNote,
        musicAnalysis,
        promptDirectorInput,
        resolvedStyleDecision
      );
    const liked = promptDirectorInput.likedComments ?? [];
    const { prompt: directorImagePrompt, contributions } = promptBrief && cleanedPrompt
      ? composeCommentInfluence(cleanedPrompt, liked, promptBrief.commentInfluence, finalPrompt => [
          ...validateSceneContent(finalPrompt, promptDirectorInput),
          ...validateStyleExecution({
            decision: promptBrief.styleDecision,
            finalPrompt,
            negativePrompt: promptBrief.negativePrompt,
            lockedDecision: promptDirectorInput.lockedStyleDecision,
          }),
        ])
      : {
          prompt: baseImagePrompt,
          contributions: liked.map(({ messageId }) => ({
            messageId, detail: null, status: "base-fallback" as const,
          })),
        };
    const preparedImagePrompt = appendLandscapeFormatConstraint(
      appendCoCreationConstraints(
        appendVisualPresetPrompt(directorImagePrompt, presets || {}),
        promptDirectorInput,
        promptBrief
      )
    );
    const negativePrompt = appendHumanPresenceNegativeConstraints(
      appendStyleNegativeConstraints(
        appendVisualBriefNegativeConstraints(
          promptBrief?.negativePrompt || buildHumanPresenceNegativePrompt(promptDirectorInput.humanPresence),
          promptDirectorInput
        ),
        resolvedStyleDecision
      ),
      promptDirectorInput.humanPresence
    );

    const imageStartedAt = Date.now();
    const imageAttempt = await generateImageWithHumanQualityControl(
      preparedImagePrompt,
      negativePrompt,
      promptDirectorInput.humanPresence,
      resolvedStyleDecision
    );
    const imagePrompt = imageAttempt.finalPrompt;
    const commentInfluence = contributions.map(item => ({
      ...deliveredContribution(item, imagePrompt),
      speakerId: conversationState?.messages.find(message => message.id === item.messageId)?.speakerId,
    }));
    const imageResult = imageAttempt.result;
    timings.imageGenerationAttempts = imageAttempt.attempts;
    timings.imageGenerationMs = Date.now() - imageStartedAt;

    const saveStartedAt = Date.now();
    const savedImage = await saveGeneratedImage(imageResult.remoteImageUrl, runId);
    timings.imageDownloadMs = Date.now() - saveStartedAt;

    timings.totalMs = Date.now() - startedAt.getTime();

    const runLog = {
      runId,
      createdAt: startedAt.toISOString(),
      completedAt: new Date().toISOString(),
      status: "success",
      input: {
        musicAnalysis,
        musicProfile,
        visualBrief,
        conversationState,
        comments: normalizedComments,
        commentWeights,
        presets,
        userNote: effectiveUserNote,
        humanPresence: promptDirectorInput.humanPresence,
        ...(commentFeedback ? { commentFeedback: { liked: commentFeedback.liked, rejected: [...commentFeedback.rejected] } } : {}),
        styleSelection: musicStyleMatch
          ? {
              selectorVersion: musicStyleMatch.selectorVersion,
              curation: musicStyleMatch,
            }
          : null,
      },
      prompt: {
        source: promptSource,
        director: {
          initial: initialDirectorStep,
          attempts: promptDirectorLoop.attempts,
          repairs: repairDirectorSteps,
          repair: repairDirectorStep,
          final: finalDirectorStep,
        },
        baseImagePrompt,
        directorImagePrompt,
        styleDecision: resolvedStyleDecision,
        visualPresetPrompt: promptDirectorInput.visualPreset,
        preparedImagePrompt,
        finalImagePrompt: imagePrompt,
        commentInfluence,
        negativePrompt,
        safetyRewrite: imageAttempt.safetyRewrite,
        humanQualityControl: imageAttempt.qualityControl,
      },
      image: {
        attempts: imageAttempt.attemptLog,
        provider: imageResult.provider,
        model: imageResult.model,
        imageSize: imageResult.imageSize,
        requestId: imageResult.requestId,
        usage: imageResult.usage,
        remoteUrl: imageResult.remoteImageUrl,
        localUrl: savedImage.publicUrl,
        storagePath: savedImage.storagePath,
        bytes: savedImage.bytes,
        contentType: savedImage.contentType,
      },
      timings,
    };
    const logPath = await writeGenerationRunLog(runId, runLog);
    if (!skipPersistence) await insertGenerationRun({
      id: runId,
      sessionId,
      trialId,
      generationRole,
      condition,
      createdAt: startedAt.toISOString(),
      selectedCharacters,
      presets,
      userNote: effectiveUserNote,
      musicAnalysis,
      musicProfile,
      conversationState,
      visualBrief,
      musicianComments: normalizedComments,
      promptDirector: runLog.prompt.director,
      finalImagePrompt: imagePrompt,
      negativePrompt,
      imageUrl: savedImage.publicUrl,
      remoteImageUrl: imageResult.remoteImageUrl,
      imageProvider: imageResult.provider,
      imageModel: imageResult.model,
      imageSize: imageResult.imageSize,
      imageRequestId: imageResult.requestId || "",
      timings,
      modelConfig: getGenerationModelConfig(),
      runLog,
      logPath,
    });


    if (trialId && !skipPersistence) {
      if (generationRole === "direct_baseline") {
        await completeBaselineJob(trialId, runId);
      } else if (primaryCoCreatedTrialId) {
        await updateStudyTrial({ id: trialId, coCreatedRunId: runId, status: "evaluating" });
      }
    }

    return Response.json({
      runId,
      trialId,
      generationRole,
      sessionId,
      imageUrl: savedImage.publicUrl,
      remoteImageUrl: imageResult.remoteImageUrl,
      prompt: imagePrompt,
      negativePrompt,
      promptSource,
      styleDecision: resolvedStyleDecision,
      commentInfluence,
      promptDirector: {
        source: promptSource,
        result: promptBrief,
        validation: finalDirectorStep.validation,
        repaired: Boolean(repairDirectorStep),
        meta: finalDirectorStep.meta,
      },
      presets,
      provider: imageResult.provider,
      model: imageResult.model,
      imageSize: imageResult.imageSize,
      requestId: imageResult.requestId,
      usage: imageResult.usage,
      promptSafetyRewrite: imageAttempt.safetyRewrite,
      humanPresence: promptDirectorInput.humanPresence,
      humanQualityControl: imageAttempt.qualityControl,
      logPath,
      logRef: logPath,
      timings,
    });
  } catch (error) {
    if (baselineTrialId) {
      await failBaselineJob(
        baselineTrialId,
        error instanceof Error ? error.message : String(error)
      ).catch(() => undefined);
    }
    if (primaryCoCreatedTrialId) {
      await updateStudyTrial({ id: primaryCoCreatedTrialId, status: "interacting" }).catch(() => undefined);
    }
    timings.totalMs = Date.now() - startedAt.getTime();
    const imagePipelineError =
      error instanceof ImageGenerationPipelineError ? error : null;
    await writeGenerationRunLog(runId, {
      runId,
      createdAt: startedAt.toISOString(),
      completedAt: new Date().toISOString(),
      status: "error",
      error: error instanceof Error ? error.message : String(error),
      imageAttempts: imagePipelineError?.attemptLog,
      promptSafetyRewrite: imagePipelineError?.safetyRewrite,
      timings,
    }).catch((logError) => {
      console.error("Failed to write generation error log:", logError);
    });

    console.error("Image generation failed:", {
      error: error instanceof Error ? error.message : String(error),
      runId,
      imageAttempts: imagePipelineError?.attemptLog,
      promptSafetyRewrite: imagePipelineError?.safetyRewrite,
    });
    return Response.json(
      {
        runId,
        error: "Image generation failed",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}
