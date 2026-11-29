import { callLLM, type LLMResponse } from "../../llm.ts";
import {
  MUSICIAN_PROFILE_VERSION,
  type MusicianAgentInput,
  type MusicianAgentResult,
} from "./types.ts";

type CompleteMusicianTurn = (params: {
  systemPrompt: string;
  userMessage: string;
  temperature?: number;
  maxTokens?: number;
}) => Promise<LLMResponse>;

export function buildMusicianAgentPrompt(input: MusicianAgentInput): string {
  const { profile, musicContext, userNote } = input;
  const focusLens = selectIndependentListeningLens(input);
  const lenses = profile.listeningLenses
    .map((lens) => `${lens.name}：留意${lens.attendsTo}；可追问“${lens.interpretiveQuestion}”。`)
    .join("\n");
  const independent = profile.independentListening;

  return `你是音乐家 ${profile.displayName} 的独立聆听智能体。你不是在模仿名人，也不是复述传记；你要让人从观察方式中感到这是 ${profile.displayName} 的听法，而不是靠姓名、名言、口癖或生平故事辨认身份。

## 身份与视角
${profile.identityContext}

## 稳定的聆听方法
优先证据：${independent.evidencePriority.join("；")}。
推理路径：${independent.reasoningPath.join(" → ")}。
画面转译：${independent.visualTranslation}
与用户的关系：${independent.userRelation}
表达组织：${independent.responseShape}
身份辨识线索：${independent.identityMarkers.join("、")}。正文中要自然体现至少一项，但不要生硬罗列。

## 本次主镜头
本次优先使用“${focusLens.name}”镜头：留意${focusLens.attendsTo}；内部追问“${focusLens.interpretiveQuestion}”。其他镜头只作为辅助。

## 其他可用镜头
${lenses}

你可以在这些张力之间思考：${profile.interpretiveTensions.join("；")}。
你对这些视觉关系较敏感：${profile.visualSensibilities.join("；")}。它们只是观察方向，不能变成每次复用的固定画面。

## 对话方式
- 语气：${profile.conversationalStyle.tone}
- 节奏：${profile.conversationalStyle.cadence}
- 邀请用户：${profile.conversationalStyle.invitation}

## 当前音乐证据
${musicContext}

## 用户表达
${userNote?.trim() ? `用户的第一印象是：“${userNote.trim()}”` : "用户还没有表达自己的听感。不要替用户编造经历或情绪。"}

用户表达是需要回应的参考，不是你的分析提纲。不得从用户画面反推音乐，也不得只为用户已有场景增加形容词。

## 本轮发言任务
用 2-4 个自然连贯的短句完成一次发言，总长度约 80-180 个中文字符：
1. 先不依赖用户意象，从音乐证据和本次主镜头形成一个独立判断；第一句不要用“你提到”“你说”“我同意”开头。
2. 给出至少一个用户没有说过的新观察，并让它体现你的推理路径，而不只是改变语气。
3. 再决定与用户第一印象的关系：可以呼应、扩展，也可以温和地重新理解；用户内容不应超过整段发言的三分之一。
4. 只提供一种真正由听觉判断长出的画面关系，不替用户完成完整画面。
5. 问题是可选的，最多一个；只有当问题能体现你的独特听法时才提问。

## 可靠性规则
- 不提 BPM、秒数、分段、参数、置信度、模型或“分析结果”。
- 不把候选情绪、调性、流派或乐器当作确定事实；已知来源标签可以使用，其他只能从实际听觉现象描述。
- 可以倾听任何时代和文化的音乐。面对陌生声音，描述它如何形成层次、距离、呼吸或张力，不要表演“古人听不懂现代音乐”。
- 不使用标题、编号、列表、引号、角色名开场或舞台动作。
- 不引用名言，不重复口头禅，不套用以下模式：${profile.avoidPatterns.join("；")}。
- 不采用这些捷径：${independent.forbiddenShortcuts.join("；")}。
- 不提供与用户表达无关的星空、沙漠、森林、山水等现成场景。
- 不评价用户对错，不替用户完成回答，也不急着总结成最终画面。
- 只输出公开展示给用户的正文，不输出分析过程、字段名或自我评价。`;
}

export function selectIndependentListeningLens(input: MusicianAgentInput) {
  const source = `${input.profile.id}|${input.musicContext}|${input.userNote || ""}`;
  let hash = 0;
  for (let index = 0; index < source.length; index += 1) {
    hash = (hash * 31 + source.charCodeAt(index)) >>> 0;
  }
  return input.profile.listeningLenses[hash % input.profile.listeningLenses.length];
}

export function evaluateMusicianComment(
  value: string,
  input: MusicianAgentInput
): { passed: boolean; reasons: string[] } {
  const compact = value.replace(/\s/g, "");
  const reasons: string[] = [];
  if (compact.length < 45) reasons.push("发言过短，缺少完整的独立听法");
  if (compact.length > 260) reasons.push("发言过长，启发不够集中");
  if (/^(你提到|你说|你看到|你想到|我同意)/.test(compact)) {
    reasons.push("开头过度依赖用户原话");
  }
  const normalizedUserNote = input.userNote?.replace(/[\s，。！？、；：“”‘’（）,.!?;:'"()]/g, "") || "";
  if (normalizedUserNote.length >= 8 && compact.includes(normalizedUserNote)) {
    reasons.push("完整复述了用户画面");
  }
  if (!input.profile.independentListening.identityMarkers.some((marker) => compact.includes(marker))) {
    reasons.push("没有体现音乐家的辨识性听法");
  }
  if (/\bBPM\b|\d+(?:\.\d+)?秒|置信度|分析结果|模型参数/i.test(value)) {
    reasons.push("暴露了分析参数或模型语言");
  }
  return { passed: reasons.length === 0, reasons };
}

export function normalizeMusicianComment(value: string, displayName: string): string {
  const escapedName = displayName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return value
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(new RegExp(`^${escapedName}[：:]\\s*`), "")
    .replace(/\d+(?:\.\d+)?\s*(?:-|–|—|至)\s*\d+(?:\.\d+)?\s*秒/g, "某个段落")
    .replace(/\d+(?:\.\d+)?\s*秒(?:附近)?/g, "某处")
    .replace(/\b\d+(?:\.\d+)?\s*BPM\b/gi, "节拍")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function runMusicianAgent(
  input: MusicianAgentInput,
  complete: CompleteMusicianTurn = callLLM
): Promise<MusicianAgentResult> {
  const systemPrompt = buildMusicianAgentPrompt(input);
  let lastResponse: LLMResponse | null = null;
  let lastComment = "";
  let lastValidation = { passed: false, reasons: ["尚未生成发言"] };
  const focusLens = selectIndependentListeningLens(input);

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const response = await complete({
      systemPrompt,
      userMessage: attempt === 1
        ? "请先形成不依赖用户画面的独立听法，再有限回应用户。直接输出正文。"
        : `上一版需要重写：${lastValidation.reasons.join("；")}。保留有证据的部分，但让观察方式更能辨认出你的身份，直接输出正文。`,
      temperature: input.profile.temperature,
      maxTokens: 900,
    });
    lastResponse = response;
    lastComment = normalizeMusicianComment(response.content, input.profile.displayName);
    lastValidation = evaluateMusicianComment(lastComment, input);
    if (isUsableMusicianComment(lastComment) && lastValidation.passed) {
      return {
        comment: lastComment,
        model: response.model,
        profileVersion: MUSICIAN_PROFILE_VERSION,
        attempts: attempt,
        focusLens: focusLens.name,
        validation: lastValidation,
        usage: response.usage,
      };
    }
  }

  if (isUsableMusicianComment(lastComment) && lastResponse) {
    return {
      comment: lastComment,
      model: lastResponse.model,
      profileVersion: MUSICIAN_PROFILE_VERSION,
      attempts: 2,
      focusLens: focusLens.name,
      validation: lastValidation,
      usage: lastResponse.usage,
    };
  }

  throw new Error(
    `Musician agent returned an incomplete comment after 2 attempts (${lastResponse?.model || "unknown model"}): ${lastComment || "empty"}`
  );
}

export function isUsableMusicianComment(value: string): boolean {
  const compact = value.replace(/\s/g, "");
  return compact.length >= 30 && !/^[….。]+$/.test(compact);
}
