import assert from "node:assert/strict";
import test from "node:test";
import {
  applyLockedStyleDecision,
  createCatalogStyleDecision,
  selectFallbackStyleDecision,
  STYLE_CATALOG,
  validateStyleExecution,
} from "../lib/prompts/style-catalog.ts";

test("style catalog exposes ten distinct production styles without named imitation", () => {
  assert.equal(STYLE_CATALOG.length, 10);
  assert.equal(new Set(STYLE_CATALOG.map((card) => card.id)).size, 10);
  const productionText = STYLE_CATALOG
    .map((card) => `${card.label} ${card.productionPrompt}`)
    .join(" ");
  assert.doesNotMatch(productionText, /Shinkai|新海诚|JOJO|荒木|Ghibli|Pixar|Disney/i);
  assert.ok(STYLE_CATALOG.every((card) => card.executionKeywords.length >= 3));
  assert.equal(new Set(STYLE_CATALOG.map((card) => card.productionPrompt)).size, 10);
  for (const card of STYLE_CATALOG) {
    const decision = createCatalogStyleDecision(card, [`Evidence selected for ${card.id}.`]);
    assert.deepEqual(validateStyleExecution({
      decision,
      finalPrompt: `A distinct scene rendered with ${card.executionKeywords.slice(0, 3).join(", ")}.`,
      negativePrompt: card.avoid.join(", "),
    }), []);
  }
});

test("style execution accepts a copied catalog card that is visible in both prompts", () => {
  const decision = createCatalogStyleDecision(STYLE_CATALOG[2], ["Heavy timbre and broad dynamics."]);
  const errors = validateStyleExecution({
    decision,
    finalPrompt: `A chamber rendered as ${decision.executionKeywords.slice(0, 3).join(", ")}, with directional light and deep spatial layers.`,
    negativePrompt: decision.avoid.join(", "),
  });
  assert.deepEqual(errors, []);
});

test("style execution rejects vague custom styles and named imitation", () => {
  const vague = {
    source: "custom" as const,
    primaryStyleId: "custom",
    label: "digital illustration",
    confidence: 0.7,
    evidence: ["bright melody"],
    adaptation: "Use it for the scene.",
    secondaryTechnique: "",
    productionPrompt: "Use a Shinkai-inspired cinematic cartoon style with pretty lighting.",
    executionKeywords: ["cartoon", "pretty light", "digital"],
    avoid: ["bad art"],
  };
  const errors = validateStyleExecution({
    decision: vague,
    finalPrompt: "A digital cartoon with pretty light across a wide room.",
    negativePrompt: "bad art",
  });
  assert.ok(errors.some((error) => error.includes("prohibited named references")));
  assert.ok(errors.some((error) => error.includes("too vague")));
  assert.ok(errors.some((error) => error.includes("vague label")));
});

test("locked trial style cannot be replaced by another valid style", () => {
  const locked = createCatalogStyleDecision(STYLE_CATALOG[0], ["Electronic pulse."]);
  const replacement = createCatalogStyleDecision(STYLE_CATALOG[4], ["Concrete setting."]);
  const errors = validateStyleExecution({
    decision: replacement,
    finalPrompt: replacement.executionKeywords.join(", "),
    negativePrompt: replacement.avoid.join(", "),
    lockedDecision: locked,
  });
  assert.ok(errors.includes("styleDecision does not match the locked trial style"));
});

test("the server restores the trial style before validating a director draft", () => {
  const locked = createCatalogStyleDecision(STYLE_CATALOG[3], ["music:rhythm.beatStrength=0.9"]);
  const modelStyle = { ...locked, confidence: 0.8, adaptation: "Reinterpreted for the scene." };
  const finalPrompt = `A new scene using ${locked.executionKeywords.slice(0, 3).join(", ")}.`;
  const normalized = applyLockedStyleDecision({ styleDecision: modelStyle, finalPrompt }, locked);

  assert.deepEqual(normalized.styleDecision, locked);
  assert.deepEqual(validateStyleExecution({
    decision: normalized.styleDecision,
    finalPrompt: normalized.finalPrompt,
    negativePrompt: locked.avoid.join(", "),
    lockedDecision: locked,
  }), []);
  assert.notEqual(normalized.styleDecision, modelStyle);
});

test("deterministic fallback reacts to music evidence instead of one default style", () => {
  assert.equal(selectFallbackStyleDecision({ timbre: "warm and gentle" }).primaryStyleId, "felt_puppet");
  assert.equal(selectFallbackStyleDecision({ motion: "explosive conflict" }).primaryStyleId, "dramatic_graphic_manga");
  assert.equal(selectFallbackStyleDecision({ texture: "electronic pulse" }).primaryStyleId, "pixel_8bit");
});
