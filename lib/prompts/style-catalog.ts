export type StyleSelectionScope = "all_sources" | "shared_music_only";

export interface StyleCard {
  id: string;
  label: string;
  description: string;
  productionPrompt: string;
  executionKeywords: string[];
  suitableSignals: string[];
  avoid: string[];
}

export interface StyleDecision {
  source: "catalog" | "custom";
  primaryStyleId: string;
  label: string;
  confidence: number;
  evidence: string[];
  adaptation: string;
  secondaryTechnique: string;
  productionPrompt: string;
  executionKeywords: string[];
  avoid: string[];
}

const PROHIBITED_STYLE_REFERENCES = [
  "shinkai",
  "makoto shinkai",
  "新海诚",
  "jojo",
  "荒木飞吕彦",
  "荒木飛呂彦",
  "studio ghibli",
  "ghibli",
  "pixar",
  "disney",
  "miyazaki",
  "宫崎骏",
];

const VAGUE_STYLE_LABELS = [
  "digital illustration",
  "painterly style",
  "cartoon style",
  "cinematic art",
  "digital art",
  "illustration",
];

export const STYLE_CATALOG: StyleCard[] = [
  {
    id: "pixel_8bit",
    label: "经典 8-bit 像素游戏",
    description: "适合清晰脉冲、重复节奏、电子质感与关卡式空间。",
    productionPrompt: "Render as authentic 8-bit pixel art with a strict low-resolution grid, hard pixel edges, a limited indexed color palette, tile-based spatial layers, and deliberately simplified silhouettes.",
    executionKeywords: ["8-bit", "pixel art", "low-resolution grid", "limited color palette", "hard pixel edges"],
    suitableSignals: ["脉冲明确", "高重复", "电子音色", "节奏跳跃", "关卡式推进"],
    avoid: ["smooth vector gradients", "soft painterly edges", "high-resolution digital illustration"],
  },
  {
    id: "luminous_cinematic_anime",
    label: "通透电影级日系动画",
    description: "适合抒情旋律、天气意象、空间打开与细腻情绪渐变。",
    productionPrompt: "Use a luminous hand-painted cinematic animation background with precise atmospheric perspective, layered weather, radiant natural light, finely observed environmental detail, restrained character rendering, and a wide cinematic composition.",
    executionKeywords: ["hand-painted animation", "atmospheric perspective", "layered weather", "radiant natural light", "cinematic composition"],
    suitableSignals: ["旋律抒情", "空间开阔", "亮度渐变", "天气感", "情绪缓慢展开"],
    avoid: ["franchise character design", "generic cel-shaded cartoon", "oversized glossy eyes"],
  },
  {
    id: "expressive_oil",
    label: "表现性油画",
    description: "适合厚重音色、复杂情绪、宽动态与层层积累的结构。",
    productionPrompt: "Use expressive oil painting with visible impasto, palette-knife fractures, translucent glazing over a dark ground, materially layered pigment, decisive brush direction, and deep tonal modeling.",
    executionKeywords: ["oil painting", "impasto", "palette-knife", "translucent glazing", "layered pigment"],
    suitableSignals: ["音色厚重", "动态跨度大", "情绪复杂", "结构积累", "粗粝质感"],
    avoid: ["flat digital cartoon shading", "plastic surfaces", "airbrushed smoothness"],
  },
  {
    id: "dramatic_graphic_manga",
    label: "高戏剧张力时装感漫画",
    description: "适合强重音、冲突、戏剧转折、人物张力与方向明确的推进。",
    productionPrompt: "Use high-drama graphic manga language with angular sculptural forms, forceful variable-width ink lines, extreme perspective, hard-edged shadows, fashion-forward silhouettes, and bold radiating composition without referencing any existing franchise.",
    executionKeywords: ["graphic manga", "variable-width ink lines", "extreme perspective", "hard-edged shadows", "angular sculptural forms"],
    suitableSignals: ["强重音", "冲突明显", "快速转折", "戏剧推进", "高对比"],
    avoid: ["existing franchise likeness", "named character costume", "generic superhero imitation"],
  },
  {
    id: "live_action_cinema",
    label: "真人实拍电影",
    description: "适合具体空间、现实叙事、可信人物关系与环境细节。",
    productionPrompt: "Render as a live-action cinematic frame with physically credible materials, natural skin and fabric when people are authorized, a specific camera lens and depth of field, motivated practical lighting, restrained color grading, and believable environmental detail.",
    executionKeywords: ["live-action cinematic frame", "camera lens", "depth of field", "practical lighting", "physically credible materials"],
    suitableSignals: ["具体场景", "现实叙事", "人物关系", "环境细节", "镜头感"],
    avoid: ["cartoon proportions", "plastic 3D rendering", "painterly brush simulation"],
  },
  {
    id: "clay_stop_motion",
    label: "黏土定格动画",
    description: "适合颗粒感、节奏顿挫、俏皮动作与微缩叙事。",
    productionPrompt: "Build a handcrafted clay stop-motion scene with visible fingerprints, slightly uneven hand-shaped forms, miniature practical sets, incremental frame-by-frame poses, tactile matte clay surfaces, and soft controlled studio lighting.",
    executionKeywords: ["clay stop-motion", "visible fingerprints", "hand-shaped forms", "miniature practical sets", "matte clay"],
    suitableSignals: ["节奏顿挫", "颗粒质感", "俏皮动作", "微缩空间", "不规则重复"],
    avoid: ["perfect CGI smoothness", "glossy plastic", "flat vector illustration"],
  },
  {
    id: "crayon_drawing",
    label: "儿童蜡笔涂鸦",
    description: "适合直接、自由、天真、跳跃和不受透视约束的联想。",
    productionPrompt: "Draw with wax crayons on textured paper using grainy pressure marks, naive but intentional contours, irregular color fill, visible paper gaps, freely distorted scale, and spontaneous overlapping gestures.",
    executionKeywords: ["wax crayons", "textured paper", "grainy pressure marks", "irregular color fill", "naive contours"],
    suitableSignals: ["自由联想", "轻快", "天真", "非逻辑跳跃", "简单直接"],
    avoid: ["polished digital line art", "perfect perspective", "smooth gradient rendering"],
  },
  {
    id: "felt_puppet",
    label: "手工毛毡玩偶",
    description: "适合柔软音色、亲密叙事、温暖空间与小尺度情感。",
    productionPrompt: "Construct a handmade felt-puppet tableau with visible wool fibers, layered cut-felt shapes, small stitched seams, softly stuffed volumes, a miniature fabric stage, and warm diffused shadows.",
    executionKeywords: ["felt-puppet", "wool fibers", "stitched seams", "layered cut-felt", "miniature fabric stage"],
    suitableSignals: ["柔软音色", "亲密", "温暖", "低强度", "小尺度叙事"],
    avoid: ["hard plastic shine", "photoreal skin", "seamless CGI surfaces"],
  },
  {
    id: "chibi_3d",
    label: "3D 卡通 Q 版",
    description: "适合明快节奏、角色驱动、轻型叙事与玩具般体积。",
    productionPrompt: "Use polished chibi-inspired 3D animation with compact rounded volumes, simplified proportions, clear readable silhouettes, toy-like materials with controlled roughness, soft global illumination, and expressive staging without copying existing characters.",
    executionKeywords: ["chibi-inspired 3D", "rounded volumes", "simplified proportions", "toy-like materials", "soft global illumination"],
    suitableSignals: ["明快节奏", "角色感", "轻型叙事", "圆润运动", "清晰轮廓"],
    avoid: ["existing character likeness", "generic mobile-game asset", "overly glossy plastic"],
  },
  {
    id: "ink_animation",
    label: "中国水墨动画",
    description: "适合气息、留白、流动、疏密变化与传统声学质感。",
    productionPrompt: "Use Chinese ink animation with animated wet-on-wet diffusion, dry-brush accents, visible xuan-paper fibers, breathing negative space, layered ink values, and forms that emerge, dissolve, and transform through brush movement rather than becoming a generic landscape.",
    executionKeywords: ["Chinese ink animation", "wet-on-wet diffusion", "dry-brush", "xuan-paper fibers", "negative space"],
    suitableSignals: ["气息明显", "疏密变化", "流动", "留白", "传统声学质感"],
    avoid: ["default mountain landscape", "static decorative ink wash", "generic gray-green scenery"],
  },
];

export function getStyleCard(id: string): StyleCard | undefined {
  return STYLE_CATALOG.find((card) => card.id === id);
}

export function createCatalogStyleDecision(card: StyleCard, evidence: string[] = []): StyleDecision {
  return {
    source: "catalog",
    primaryStyleId: card.id,
    label: card.label,
    confidence: 0.5,
    evidence,
    adaptation: "Apply the medium to this specific visual concept without importing a stock scene.",
    secondaryTechnique: "",
    productionPrompt: card.productionPrompt,
    executionKeywords: [...card.executionKeywords],
    avoid: [...card.avoid],
  };
}

export function selectFallbackStyleDecision(source: unknown): StyleDecision {
  const text = JSON.stringify(source || {}).toLowerCase();
  const rules: Array<{ id: string; terms: string[] }> = [
    { id: "pixel_8bit", terms: ["electronic", "chiptune", "pulse", "dense", "跳跃", "电子", "脉冲"] },
    { id: "luminous_cinematic_anime", terms: ["lyrical", "bright", "weather", "open", "抒情", "明亮", "天气", "开阔"] },
    { id: "dramatic_graphic_manga", terms: ["explosive", "forceful", "tense", "burst", "爆发", "激烈", "冲突", "强烈"] },
    { id: "clay_stop_motion", terms: ["percussive", "quirky", "granular", "断奏", "颗粒", "顿挫"] },
    { id: "crayon_drawing", terms: ["naive", "childlike", "spontaneous", "天真", "自由", "童趣"] },
    { id: "felt_puppet", terms: ["soft", "warm", "gentle", "intimate", "柔软", "温暖", "亲密"] },
    { id: "chibi_3d", terms: ["playful", "cheerful", "bouncy", "欢快", "活泼", "轻快"] },
    { id: "ink_animation", terms: ["sparse", "flowing", "breath", "traditional", "稀疏", "流动", "气息", "传统"] },
    { id: "live_action_cinema", terms: ["realistic", "concrete scene", "narrative", "写实", "现实", "具体场景"] },
    { id: "expressive_oil", terms: ["rough", "complex", "heavy", "dynamic", "粗粝", "复杂", "厚重", "动态"] },
  ];
  let winner = { id: "", score: 0 };
  for (const rule of rules) {
    const score = rule.terms.reduce((sum, term) => sum + (text.includes(term) ? 1 : 0), 0);
    if (score > winner.score) winner = { id: rule.id, score };
  }
  const fallbackIndex = [...text].reduce((sum, character) => sum + character.charCodeAt(0), 0) % STYLE_CATALOG.length;
  const card = getStyleCard(winner.id) || STYLE_CATALOG[fallbackIndex] || STYLE_CATALOG[0];
  return createCatalogStyleDecision(card, ["Deterministic fallback selected from the available source evidence."]);
}

export function isStyleDecision(value: unknown): value is StyleDecision {
  if (!value || typeof value !== "object") return false;
  const decision = value as Record<string, unknown>;
  return (
    (decision.source === "catalog" || decision.source === "custom") &&
    typeof decision.primaryStyleId === "string" &&
    typeof decision.label === "string" &&
    typeof decision.confidence === "number" && Number.isFinite(decision.confidence) &&
    Array.isArray(decision.evidence) && decision.evidence.every((item) => typeof item === "string") &&
    typeof decision.adaptation === "string" &&
    typeof decision.secondaryTechnique === "string" &&
    typeof decision.productionPrompt === "string" &&
    Array.isArray(decision.executionKeywords) && decision.executionKeywords.every((item) => typeof item === "string") &&
    Array.isArray(decision.avoid) && decision.avoid.every((item) => typeof item === "string")
  );
}

function normalizeComparableText(value: string): string {
  return value.toLowerCase().replace(/[\s_-]+/g, " ").trim();
}

function sameStringArray(left: string[], right: string[]): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function styleDecisionsEqual(left: StyleDecision, right: StyleDecision): boolean {
  return (
    left.source === right.source &&
    left.primaryStyleId === right.primaryStyleId &&
    left.label === right.label &&
    left.confidence === right.confidence &&
    sameStringArray(left.evidence, right.evidence) &&
    left.adaptation === right.adaptation &&
    left.secondaryTechnique === right.secondaryTechnique &&
    left.productionPrompt === right.productionPrompt &&
    sameStringArray(left.executionKeywords, right.executionKeywords) &&
    sameStringArray(left.avoid, right.avoid)
  );
}

export function applyLockedStyleDecision<T extends { styleDecision: StyleDecision }>(
  brief: T,
  lockedDecision: StyleDecision | null
): T {
  return lockedDecision ? { ...brief, styleDecision: lockedDecision } : brief;
}

export function validateStyleExecution(params: {
  decision: unknown;
  finalPrompt: string;
  negativePrompt: string;
  lockedDecision?: StyleDecision | null;
}): string[] {
  const errors: string[] = [];
  if (!isStyleDecision(params.decision)) {
    return ["Missing or malformed styleDecision"];
  }

  const decision = params.decision;
  if (decision.confidence < 0 || decision.confidence > 1) {
    errors.push("styleDecision confidence must be between 0 and 1");
  }
  if (decision.evidence.length === 0 || !decision.evidence.every((item) => typeof item === "string" && item.trim())) {
    errors.push("styleDecision must include concrete evidence");
  }
  if (!decision.adaptation.trim()) {
    errors.push("styleDecision must explain its adaptation");
  }
  if (decision.executionKeywords.length < 3 || decision.executionKeywords.length > 6) {
    errors.push("styleDecision executionKeywords must contain three to six terms");
  }

  const styleText = normalizeComparableText([
    decision.label,
    decision.productionPrompt,
    decision.secondaryTechnique,
  ].join(" "));
  const prohibited = PROHIBITED_STYLE_REFERENCES.filter((term) =>
    styleText.includes(normalizeComparableText(term))
  );
  if (prohibited.length > 0) {
    errors.push(`styleDecision contains prohibited named references: ${prohibited.join(", ")}`);
  }

  if (decision.source === "catalog") {
    const card = getStyleCard(decision.primaryStyleId);
    if (!card) {
      errors.push(`Unknown catalog style: ${decision.primaryStyleId}`);
    } else {
      if (decision.label !== card.label) errors.push("styleDecision changed the catalog label");
      if (decision.productionPrompt !== card.productionPrompt) errors.push("styleDecision changed the catalog productionPrompt");
      if (!sameStringArray(decision.executionKeywords, card.executionKeywords)) {
        errors.push("styleDecision changed the catalog executionKeywords");
      }
      if (!sameStringArray(decision.avoid, card.avoid)) {
        errors.push("styleDecision changed the catalog avoid list");
      }
    }
  } else {
    if (decision.primaryStyleId !== "custom") {
      errors.push("Custom styleDecision must use primaryStyleId=custom");
    }
    const productionWordCount = decision.productionPrompt.trim().split(/\s+/).filter(Boolean).length;
    if (productionWordCount < 18) {
      errors.push("Custom styleDecision productionPrompt is too vague");
    }
    const customDetailGroups = [
      /\b(?:oil|ink|wax|clay|felt|paper|pigment|fabric|film|graphite|ceramic|metal|glass|wood|material)\b/i,
      /\b(?:brush|stroke|line|mark|grain|texture|surface|stitch|pixel|impasto|glaze|cut|layer)\w*/i,
      /\b(?:perspective|depth|composition|spatial|foreground|background|plane|scale|volume)\b/i,
      /\b(?:light|lighting|shadow|color|palette|tonal|illumination|exposure|contrast)\w*/i,
    ];
    const describedGroups = customDetailGroups.filter((pattern) =>
      pattern.test(decision.productionPrompt)
    ).length;
    if (describedGroups < 3) {
      errors.push("Custom styleDecision must specify material, mark-making, space, and lighting behavior");
    }
    if (VAGUE_STYLE_LABELS.includes(normalizeComparableText(decision.label))) {
      errors.push("Custom styleDecision uses a vague label");
    }
  }

  if (params.lockedDecision && !styleDecisionsEqual(decision, params.lockedDecision)) {
    errors.push("styleDecision does not match the locked trial style");
  }

  const promptText = normalizeComparableText(params.finalPrompt);
  const executedKeywords = decision.executionKeywords.filter((keyword) =>
    promptText.includes(normalizeComparableText(keyword))
  );
  if (executedKeywords.length < 2) {
    errors.push("finalPrompt does not concretely execute the selected style");
  }

  const negativeText = normalizeComparableText(params.negativePrompt);
  const missingAvoid = decision.avoid.filter((term) =>
    !negativeText.includes(normalizeComparableText(term))
  );
  if (missingAvoid.length > 0) {
    errors.push(`negativePrompt is missing style-specific avoid terms: ${missingAvoid.join(", ")}`);
  }

  return errors;
}
