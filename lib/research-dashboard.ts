import {
  CURRENT_STUDY_PROTOCOL_VERSION,
  usesIntegratedQuestionnaires,
  usesStreamlinedQuestionnaires,
} from "./contracts/study-trial.ts";

type RawRecord = Record<string, unknown>;

export interface RawExperimentExport {
  schemaVersion: number;
  exportedAt: string;
  sessions: RawRecord[];
  studySessions: RawRecord[];
  studyAssignmentBlocks: RawRecord[];
  sessionComparisons: RawRecord[];
  audioAnalyses: RawRecord[];
  conversationSnapshots: RawRecord[];
  visualBriefVersions: RawRecord[];
  interactionEvents: RawRecord[];
  runs: RawRecord[];
  feedback: RawRecord[];
  trials: RawRecord[];
  baselineJobs: RawRecord[];
  artworkEvaluations: RawRecord[];
  pairwiseComparisons: RawRecord[];
  labeledComparisons: RawRecord[];
  manipulationChecks: RawRecord[];
  questionnaireResponses: RawRecord[];
  annotations: RawRecord[];
  adminActions: RawRecord[];
}

export type ResearchCondition = "multi_agent" | "single_agent" | "unknown";
export type ResearchChoice = "co_created" | "direct_baseline" | "tie";
export type ResearchDataOrigin = "local" | "online" | "online_cache" | "snapshot";
export type ResearchClassification = "unclassified" | "formal" | "pilot" | "test" | "excluded";
export type ResearchEntityType = "study_session" | "trial" | "generation_run";

export interface ResearchDataAnnotation {
  entityType: ResearchEntityType;
  entityId: string;
  classification: ResearchClassification;
  cohortLabel: string;
  protected: boolean;
  excludedFromAnalysis: boolean;
  trashedAt: string;
  note: string;
  updatedAt: string;
  inheritedFrom: ResearchEntityType | null;
}

export interface ResearchScoreMetric {
  key: string;
  label: string;
  count: number;
  mean: number | null;
  median: number | null;
  distribution: [number, number, number, number, number];
}

export interface ResearchChoiceMetric {
  key: string;
  label: string;
  coCreated: number;
  baseline: number;
  tie: number;
  count: number;
}

export interface ResearchConditionSummary {
  condition: ResearchCondition;
  trials: number;
  completed: number;
  questionnaireComplete: number;
  generationComplete: number;
}

export interface ResearchSummary {
  totalTrials: number;
  completedTrials: number;
  questionnaireCompleteTrials: number;
  generationCompleteTrials: number;
  baselineCompleteTrials: number;
  completionRate: number;
  questionnaireRate: number;
  generationRate: number;
  baselineRate: number;
  conditions: ResearchConditionSummary[];
  artworkScores: ResearchScoreMetric[];
  manipulationScores: ResearchScoreMetric[];
  choices: ResearchChoiceMetric[];
}

export interface ResearchDataIssue {
  id: string;
  trialId: string;
  severity: "warning" | "error";
  code: string;
  label: string;
}

export interface ResearchRun {
  id: string;
  role: string;
  createdAt: string;
  imageUrl: string;
  remoteImageUrl: string;
  prompt: string;
  negativePrompt: string;
  imageModel: string;
  imageSize: string;
  totalMs: number | null;
  timings: unknown;
  modelConfig: unknown;
  promptDirector: unknown;
  runLog: unknown;
  raw: RawRecord;
}

export interface ResearchTrialRecord {
  id: string;
  dataOrigins: ResearchDataOrigin[];
  participantId: string;
  sessionId: string;
  studySessionId: string;
  period: number | null;
  stimulusId: string;
  condition: ResearchCondition;
  assignmentMethod: string;
  protocolVersion: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  musicProfileId: string;
  musicTitle: string;
  audioSourceKind: string;
  audioFileName: string;
  analysisMode: string;
  musicProfile: unknown;
  compatibilityAnalysis: unknown;
  conversationState: unknown;
  conversationMessages: RawRecord[];
  visualBrief: unknown;
  visualBriefVersions: RawRecord[];
  interactionEvents: RawRecord[];
  coCreatedRun: ResearchRun | null;
  baselineRun: ResearchRun | null;
  baselineJob: RawRecord | null;
  artworkEvaluation: RawRecord | null;
  comparison: {
    kind: "labeled" | "pairwise";
    musicMatchChoice: ResearchChoice | null;
    imaginationMatchChoice: ResearchChoice | null;
    overallChoice: ResearchChoice | null;
    reason: string;
  } | null;
  manipulationCheck: RawRecord | null;
  questionnaireResponses: RawRecord[];
  questionnaireComplete: boolean;
  generationComplete: boolean;
  baselineComplete: boolean;
  issues: ResearchDataIssue[];
  annotation: ResearchDataAnnotation;
  analysisEligible: boolean;
  trashed: boolean;
}

export interface ResearchStudySessionRecord {
  id: string;
  dataOrigins: ResearchDataOrigin[];
  participantId: string;
  protocolVersion: string;
  sequence: string;
  status: string;
  currentPeriod: number;
  firstSelectedAudio: RawRecord | null;
  secondSelectedAudio: RawRecord | null;
  selectedMusicianIds: string[];
  createdAt: string;
  completedAt: string;
  firstTrial: ResearchTrialRecord | null;
  secondTrial: ResearchTrialRecord | null;
  comparison: RawRecord | null;
  questionnaireResponses: RawRecord[];
  complete: boolean;
  issues: ResearchDataIssue[];
  annotation: ResearchDataAnnotation;
  analysisEligible: boolean;
  trashed: boolean;
}

export interface ResearchArtworkRecord {
  id: string;
  dataOrigins: ResearchDataOrigin[];
  trialId: string;
  studySessionId: string;
  participantId: string;
  period: number | null;
  condition: ResearchCondition;
  role: string;
  createdAt: string;
  musicTitle: string;
  imageUrl: string;
  remoteImageUrl: string;
  prompt: string;
  negativePrompt: string;
  imageModel: string;
  imageSize: string;
  totalMs: number | null;
  musicProfile: unknown;
  visualBrief: unknown;
  musicianComments: unknown;
  promptDirector: unknown;
  annotation: ResearchDataAnnotation;
  analysisEligible: boolean;
  trashed: boolean;
  raw: RawRecord;
}

export interface ResearchDashboardDataset {
  source: {
    kind: "database" | "snapshot" | "remote" | "remote-cache" | "combined";
    capturedAt: string;
    schemaVersion: number;
  };
  currentProtocolVersion: string;
  protocols: string[];
  summary: ResearchSummary;
  trials: ResearchTrialRecord[];
  studySessions: ResearchStudySessionRecord[];
  artworks: ResearchArtworkRecord[];
  adminActions: RawRecord[];
  dataQualityIssues: ResearchDataIssue[];
}

const LEGACY_ARTWORK_SCORE_FIELDS = [
  ["music_match_score", "音乐匹配"],
  ["imagination_match_score", "想象匹配"],
  ["agency_score", "主体感"],
  ["ownership_score", "所有权"],
  ["immersion_score", "沉浸感"],
  ["satisfaction_score", "满意度"],
] as const;

const LEGACY_MANIPULATION_SCORE_FIELDS = [
  ["perspective_multiplicity_score", "多视角感"],
  ["articulation_support_score", "表达支持"],
  ["dialogue_experience_score", "对话体验"],
] as const;

function isRecord(value: unknown): value is RawRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function rows(value: unknown): RawRecord[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function nested(record: RawRecord | null | undefined, key: string): RawRecord | null {
  const value = record?.[key];
  return isRecord(value) ? value : null;
}

function list(record: RawRecord | null | undefined, key: string): RawRecord[] {
  return rows(record?.[key]);
}

function recordValue(value: unknown): RawRecord | null {
  if (isRecord(value)) return value;
  if (typeof value !== "string" || !value) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function choice(value: unknown): ResearchChoice | null {
  return value === "co_created" || value === "direct_baseline" || value === "tie"
    ? value
    : null;
}

function condition(value: unknown): ResearchCondition {
  return value === "multi_agent" || value === "single_agent" ? value : "unknown";
}

function flag(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}

function classification(value: unknown): ResearchClassification {
  return value === "formal" || value === "pilot" || value === "test" || value === "excluded"
    ? value
    : "unclassified";
}

function annotationFor(
  data: RawExperimentExport,
  entityType: ResearchEntityType,
  entityId: string,
  inherited?: ResearchDataAnnotation
): ResearchDataAnnotation {
  const record = data.annotations.find((item) => (
    text(item.entity_type) === entityType && text(item.entity_id) === entityId
  ));
  if (!record && inherited) {
    return { ...inherited, entityType, entityId, inheritedFrom: inherited.entityType };
  }
  return {
    entityType,
    entityId,
    classification: classification(record?.classification),
    cohortLabel: text(record?.cohort_label),
    protected: flag(record?.protected),
    excludedFromAnalysis: flag(record?.excluded_from_analysis),
    trashedAt: text(record?.trashed_at),
    note: text(record?.note),
    updatedAt: text(record?.updated_at),
    inheritedFrom: null,
  };
}

function annotationIsAnalysisEligible(annotation: ResearchDataAnnotation): boolean {
  return !annotation.trashedAt
    && !annotation.excludedFromAnalysis
    && annotation.classification !== "test"
    && annotation.classification !== "excluded";
}

export function isResearchTestParticipantId(value: string): boolean {
  const participantId = value.trim().toLowerCase();
  return participantId === "1111"
    || /(^|[-_])(e2e|test)(?:[-_]|\d|$)/.test(participantId);
}

export function isReportableResearchTrial(
  trial: ResearchTrialRecord
): boolean {
  return !(
    isResearchTestParticipantId(trial.participantId)
    || !trial.analysisEligible
    || trial.trashed
    || !trial.questionnaireComplete
    || !trial.generationComplete
  );
}

function latest(records: RawRecord[]): RawRecord | null {
  return records.reduce<RawRecord | null>((selected, candidate) => {
    if (!selected) return candidate;
    const candidateTime = Date.parse(text(candidate.created_at));
    const selectedTime = Date.parse(text(selected.created_at));
    return candidateTime > selectedTime ? candidate : selected;
  }, null);
}

function findForTrial(
  records: RawRecord[],
  trialId: string,
  sessionId: string,
  startedAt?: number,
  endedAt?: number | null
): RawRecord[] {
  return records.filter((record) => {
    const recordTrialId = text(record.trial_id);
    if (recordTrialId === trialId) return true;
    if (recordTrialId || text(record.session_id) !== sessionId) return false;
    if (startedAt === undefined) return true;
    const recordTime = Date.parse(text(record.created_at));
    return Number.isFinite(recordTime)
      && recordTime >= startedAt
      && (endedAt === null || endedAt === undefined || recordTime < endedAt);
  });
}

function runRecord(record: RawRecord | null): ResearchRun | null {
  if (!record) return null;
  return {
    id: text(record.id),
    role: text(record.generation_role) || "legacy",
    createdAt: text(record.created_at),
    imageUrl: text(record.image_url),
    remoteImageUrl: text(record.remote_image_url),
    prompt: text(record.final_image_prompt),
    negativePrompt: text(record.negative_prompt),
    imageModel: text(record.image_model),
    imageSize: text(record.image_size),
    totalMs: numberOrNull(nested(record, "timings")?.totalMs),
    timings: record.timings ?? {},
    modelConfig: record.model_config ?? {},
    promptDirector: record.prompt_director ?? {},
    runLog: record.run_log ?? {},
    raw: record,
  };
}

export function exportResearchQuestionnaireItemsCsvFromDataset(
  dataset: ResearchDashboardDataset,
  trials: ResearchTrialRecord[] = dataset.trials
): string {
  const headers = [
    "participant_id", "study_session_id", "trial_id", "period", "condition",
    "stimulus_id", "music_title", "response_key", "instrument",
    "questionnaire_version", "scope", "generation_role", "run_id", "status",
    "item_id", "answer", "score_total", "metrics_json", "started_at", "completed_at",
  ];
  const selectedTrialIds = new Set(trials.map((trial) => trial.id));
  const sessionMetadata = new Map(dataset.studySessions.map((session) => [session.id, session]));
  const rowsById = new Map<string, { response: RawRecord; trial: ResearchTrialRecord | null }>();
  for (const trial of trials) {
    for (const response of trial.questionnaireResponses) {
      rowsById.set(text(response.id) || `${trial.id}:${text(response.response_key)}`, { response, trial });
    }
  }
  for (const session of dataset.studySessions) {
    if (!trials.some((trial) => trial.studySessionId === session.id)) continue;
    for (const response of session.questionnaireResponses) {
      const id = text(response.id) || `${session.id}:${text(response.response_key)}`;
      if (!rowsById.has(id)) rowsById.set(id, { response, trial: null });
    }
  }
  const lines: string[] = [];
  for (const { response, trial } of rowsById.values()) {
    const linkedTrialId = text(response.trial_id);
    if (linkedTrialId && !selectedTrialIds.has(linkedTrialId)) continue;
    const studySessionId = text(response.study_session_id) || trial?.studySessionId || "";
    const session = sessionMetadata.get(studySessionId);
    const answers = isRecord(response.answers) ? response.answers : {};
    for (const [itemId, answer] of Object.entries(answers)) {
      const values: Record<string, unknown> = {
        participant_id: text(response.participant_id) || trial?.participantId || session?.participantId,
        study_session_id: studySessionId,
        trial_id: linkedTrialId || trial?.id,
        period: response.period ?? trial?.period,
        condition: text(response.condition) || trial?.condition,
        stimulus_id: trial?.stimulusId,
        music_title: trial?.musicTitle,
        response_key: response.response_key,
        instrument: response.instrument,
        questionnaire_version: response.questionnaire_version,
        scope: response.scope,
        generation_role: response.generation_role,
        run_id: response.run_id,
        status: response.status,
        item_id: itemId,
        answer,
        score_total: response.score_total,
        metrics_json: JSON.stringify(response.metrics || {}),
        started_at: response.started_at,
        completed_at: response.completed_at,
      };
      lines.push(headers.map((header) => csvValue(values[header])).join(","));
    }
  }
  return `\uFEFF${headers.join(",")}\n${lines.join("\n")}\n`;
}

function resolveRun(
  records: RawRecord[],
  id: string,
  trialId: string,
  role: "co_created" | "direct_baseline"
): ResearchRun | null {
  const record = records.find((item) => text(item.id) === id)
    || latest(records.filter((item) =>
      text(item.trial_id) === trialId && text(item.generation_role) === role
    ));
  return runRecord(record);
}

function scoreMetric(
  trials: ResearchTrialRecord[],
  field: string,
  label: string,
  source: "artworkEvaluation" | "manipulationCheck"
): ResearchScoreMetric {
  const values = trials
    .map((trial) => numberOrNull(trial[source]?.[field]))
    .filter((value): value is number => value !== null && value >= 1 && value <= 5);
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length === 0
    ? null
    : sorted.length % 2 === 0
      ? (sorted[middle - 1] + sorted[middle]) / 2
      : sorted[middle];
  return {
    key: field,
    label,
    count: values.length,
    mean: values.length
      ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) / 100
      : null,
    median,
    distribution: [1, 2, 3, 4, 5].map(
      (score) => values.filter((value) => value === score).length
    ) as [number, number, number, number, number],
  };
}

function choiceMetric(
  trials: ResearchTrialRecord[],
  key: "musicMatchChoice" | "imaginationMatchChoice" | "overallChoice",
  label: string
): ResearchChoiceMetric {
  const values = trials
    .map((trial) => trial.comparison?.[key] || null)
    .filter((value): value is ResearchChoice => value !== null);
  return {
    key,
    label,
    coCreated: values.filter((value) => value === "co_created").length,
    baseline: values.filter((value) => value === "direct_baseline").length,
    tie: values.filter((value) => value === "tie").length,
    count: values.length,
  };
}

function rate(value: number, total: number): number {
  return total ? Math.round((value / total) * 1000) / 10 : 0;
}

export function summarizeResearchTrials(trials: ResearchTrialRecord[]): ResearchSummary {
  const completedTrials = trials.filter((trial) => trial.status === "completed").length;
  const questionnaireCompleteTrials = trials.filter((trial) => trial.questionnaireComplete).length;
  const generationCompleteTrials = trials.filter((trial) => trial.generationComplete).length;
  const baselineCompleteTrials = trials.filter((trial) => trial.baselineComplete).length;
  const conditions: ResearchCondition[] = ["multi_agent", "single_agent", "unknown"];
  return {
    totalTrials: trials.length,
    completedTrials,
    questionnaireCompleteTrials,
    generationCompleteTrials,
    baselineCompleteTrials,
    completionRate: rate(completedTrials, trials.length),
    questionnaireRate: rate(questionnaireCompleteTrials, trials.length),
    generationRate: rate(generationCompleteTrials, trials.length),
    baselineRate: rate(baselineCompleteTrials, trials.length),
    conditions: conditions
      .map((item) => {
        const matching = trials.filter((trial) => trial.condition === item);
        return {
          condition: item,
          trials: matching.length,
          completed: matching.filter((trial) => trial.status === "completed").length,
          questionnaireComplete: matching.filter((trial) => trial.questionnaireComplete).length,
          generationComplete: matching.filter((trial) => trial.generationComplete).length,
        };
      })
      .filter((item) => item.trials > 0),
    artworkScores: LEGACY_ARTWORK_SCORE_FIELDS.map(([field, label]) =>
      scoreMetric(trials, field, label, "artworkEvaluation")
    ),
    manipulationScores: LEGACY_MANIPULATION_SCORE_FIELDS.map(([field, label]) =>
      scoreMetric(trials, field, label, "manipulationCheck")
    ),
    choices: [
      choiceMetric(trials, "musicMatchChoice", "音乐匹配"),
      choiceMetric(trials, "imaginationMatchChoice", "想象／审美匹配"),
      choiceMetric(trials, "overallChoice", "总体选择"),
    ],
  };
}

function issue(
  trialId: string,
  code: string,
  label: string,
  severity: ResearchDataIssue["severity"] = "warning"
): ResearchDataIssue {
  return { id: `${trialId}:${code}`, trialId, code, label, severity };
}

function buildTrial(
  trial: RawRecord,
  data: RawExperimentExport,
  dataOrigin: ResearchDataOrigin
): ResearchTrialRecord {
  const trialId = text(trial.id);
  const sessionId = text(trial.session_id);
  const protocolVersion = text(trial.protocol_version) || "legacy";
  const studySessionId = text(trial.study_session_id);
  const sessionAnnotation = studySessionId
    ? annotationFor(data, "study_session", studySessionId)
    : undefined;
  const annotation = annotationFor(data, "trial", trialId, sessionAnnotation);
  const startedAt = Date.parse(text(trial.created_at));
  const nextTrialAt = data.trials
    .filter((candidate) =>
      text(candidate.session_id) === sessionId
      && Date.parse(text(candidate.created_at)) > startedAt
    )
    .reduce<number | null>((selected, candidate) => {
      const candidateTime = Date.parse(text(candidate.created_at));
      return selected === null || candidateTime < selected ? candidateTime : selected;
    }, null);
  const scopedRecords = (records: RawRecord[]) =>
    findForTrial(records, trialId, sessionId, startedAt, nextTrialAt);
  const audio = latest(scopedRecords(data.audioAnalyses));
  const audioProfile = nested(audio, "music_profile");
  const audioMeta = nested(audioProfile, "audio");
  const trialRuns = scopedRecords(data.runs);
  const coCreatedRun = resolveRun(
    data.runs,
    text(trial.co_created_run_id),
    trialId,
    "co_created"
  );
  const baselineRun = resolveRun(
    data.runs,
    text(trial.baseline_run_id),
    trialId,
    "direct_baseline"
  );
  const baselineJob = data.baselineJobs.find((item) => text(item.trial_id) === trialId) || null;
  const artworkEvaluation = data.artworkEvaluations.find(
    (item) => text(item.trial_id) === trialId
  ) || null;
  const labeled = data.labeledComparisons.find((item) => text(item.trial_id) === trialId) || null;
  const pairwise = data.pairwiseComparisons.find((item) => text(item.trial_id) === trialId) || null;
  const manipulationCheck = data.manipulationChecks.find(
    (item) => text(item.trial_id) === trialId
  ) || null;
  const questionnaireResponses = data.questionnaireResponses.filter(
    (item) => text(item.trial_id) === trialId
  );
  const comparison = labeled
    ? {
        kind: "labeled" as const,
        musicMatchChoice: choice(labeled.music_match_choice),
        imaginationMatchChoice: choice(labeled.imagination_match_choice),
        overallChoice: choice(labeled.overall_choice),
        reason: text(labeled.reason),
      }
    : pairwise
      ? {
          kind: "pairwise" as const,
          musicMatchChoice: choice(pairwise.music_match_choice),
          imaginationMatchChoice: choice(pairwise.aesthetic_choice),
          overallChoice: choice(pairwise.overall_choice),
          reason: text(pairwise.reason),
        }
      : null;
  const snapshots = scopedRecords(data.conversationSnapshots);
  const conversationSnapshot = latest(snapshots);
  const conversationState = conversationSnapshot?.state ?? coCreatedRun?.raw.conversation_state ?? null;
  const visualBriefVersions = scopedRecords(data.visualBriefVersions)
    .sort((a, b) => Number(a.version || 0) - Number(b.version || 0));
  const visualBrief = visualBriefVersions.at(-1)?.brief ?? coCreatedRun?.raw.visual_brief ?? null;
  const interactionEvents = scopedRecords(data.interactionEvents)
    .sort((a, b) => Date.parse(text(a.created_at)) - Date.parse(text(b.created_at)));
  const integratedProtocol = usesIntegratedQuestionnaires(protocolVersion);
  const requiredPeriodInstruments = usesStreamlinedQuestionnaires(protocolVersion)
    ? ["csi", "agency_ownership", "sus", "raw_tlx", "manipulation_check"]
    : ["csi", "sus", "raw_tlx", "manipulation_check"];
  const questionnaireComplete = integratedProtocol
    ? requiredPeriodInstruments.every(
        (instrument) => questionnaireResponses.some((response) => (
          text(response.instrument) === instrument && text(response.status) === "completed"
        ))
      ) && ["co_created", "direct_baseline"].every((role) => (
        questionnaireResponses.some((response) => (
          text(response.instrument) === "image_alignment"
          && text(response.generation_role) === role
          && text(response.status) === "completed"
        ))
      ))
    : Boolean(artworkEvaluation && (pairwise || labeled));
  const generationComplete = Boolean(
    coCreatedRun?.imageUrl && baselineRun?.imageUrl
  );
  const baselineComplete = text(baselineJob?.status) === "completed"
    && Boolean(baselineRun?.imageUrl);
  const coCreatedArtworkReviewed = integratedProtocol
    ? questionnaireResponses.some((response) => (
        text(response.instrument) === "image_alignment"
        && text(response.generation_role) === "co_created"
        && text(response.status) === "completed"
      ))
    : Boolean(artworkEvaluation);
  const artworkEvaluationStarted = interactionEvents.some(
    (event) => text(event.event_type) === "artwork-evaluation-started"
  );
  const issues: ResearchDataIssue[] = [];
  if (!audio) issues.push(issue(trialId, "missing_audio_analysis", "缺少音频分析", "error"));
  if (!coCreatedRun && ["generating", "evaluating", "completed"].includes(text(trial.status))) {
    issues.push(issue(trialId, "missing_co_created_run", "缺少共创作品记录", "error"));
  }
  if (!baselineRun && ["evaluating", "completed"].includes(text(trial.status))) {
    issues.push(issue(trialId, "missing_baseline_run", "缺少 Baseline 作品记录", "error"));
  }
  if (text(baselineJob?.status) === "failed") {
    issues.push(issue(
      trialId,
      "baseline_failed",
      `Baseline 生成失败${text(baselineJob?.error) ? `：${text(baselineJob?.error)}` : ""}`,
      "error"
    ));
  }
  if (baselineComplete && !coCreatedArtworkReviewed && !artworkEvaluationStarted) {
    issues.push(issue(
      trialId,
      "premature_baseline",
      "Baseline 已生成，但画作评价未完成；该 Trial 应排除分析",
      "error"
    ));
  }
  if (text(trial.status) === "completed" && !questionnaireComplete) {
    issues.push(issue(trialId, "incomplete_questionnaire", "Trial 已完成但问卷不完整"));
  }
  if (trialRuns.length > 0 && !text(trial.co_created_run_id) && coCreatedRun) {
    issues.push(issue(trialId, "unlinked_co_created_run", "共创作品未写入 Trial 外键"));
  }

  const runAnalysis = nested(coCreatedRun?.raw, "music_analysis");
  const sourceMetadata = nested(runAnalysis, "sourceMetadata");
  const musicTitle = text(sourceMetadata?.title)
    || text(audioMeta?.name)
    || text(audio?.file_name)
    || "未命名音乐";

  return {
    id: trialId,
    dataOrigins: [dataOrigin],
    participantId: text(trial.participant_id),
    sessionId,
    studySessionId,
    period: numberOrNull(trial.period),
    stimulusId: text(trial.stimulus_id),
    condition: condition(trial.condition),
    assignmentMethod: text(trial.assignment_method),
    protocolVersion,
    status: text(trial.status),
    createdAt: text(trial.created_at),
    updatedAt: text(trial.updated_at),
    musicProfileId: text(trial.music_profile_id),
    musicTitle,
    audioSourceKind: text(audio?.source_kind) || text(audioMeta?.sourceKind),
    audioFileName: text(audio?.file_name) || text(audioMeta?.name),
    analysisMode: text(audio?.mode),
    musicProfile: audio?.music_profile ?? coCreatedRun?.raw.music_profile ?? null,
    compatibilityAnalysis: audio?.compatibility_analysis ?? null,
    conversationState,
    conversationMessages: list(
      isRecord(conversationState) ? conversationState : null,
      "messages"
    ),
    visualBrief,
    visualBriefVersions,
    interactionEvents,
    coCreatedRun,
    baselineRun,
    baselineJob,
    artworkEvaluation,
    comparison,
    manipulationCheck,
    questionnaireResponses,
    questionnaireComplete,
    generationComplete,
    baselineComplete,
    issues,
    annotation,
    analysisEligible: annotationIsAnalysisEligible(annotation),
    trashed: Boolean(annotation.trashedAt),
  };
}

export function parseExperimentExport(value: unknown): RawExperimentExport {
  if (!isRecord(value)) throw new Error("文件不是有效的实验 JSON");
  const schemaVersion = numberOrNull(value.schemaVersion);
  if (schemaVersion === null || schemaVersion < 4) {
    throw new Error("仅支持 schemaVersion 4 或更高版本的实验导出");
  }
  if (!Array.isArray(value.trials)) throw new Error("实验导出缺少 trials 数组");
  return {
    schemaVersion,
    exportedAt: text(value.exportedAt) || new Date().toISOString(),
    sessions: rows(value.sessions),
    studySessions: rows(value.studySessions),
    studyAssignmentBlocks: rows(value.studyAssignmentBlocks),
    sessionComparisons: rows(value.sessionComparisons),
    audioAnalyses: rows(value.audioAnalyses),
    conversationSnapshots: rows(value.conversationSnapshots),
    visualBriefVersions: rows(value.visualBriefVersions),
    interactionEvents: rows(value.interactionEvents),
    runs: rows(value.runs),
    feedback: rows(value.feedback),
    trials: rows(value.trials),
    baselineJobs: rows(value.baselineJobs),
    artworkEvaluations: rows(value.artworkEvaluations),
    pairwiseComparisons: rows(value.pairwiseComparisons),
    labeledComparisons: rows(value.labeledComparisons),
    manipulationChecks: rows(value.manipulationChecks),
    questionnaireResponses: rows(value.questionnaireResponses),
    annotations: rows(value.annotations),
    adminActions: rows(value.adminActions),
  };
}

export function buildResearchDashboardDataset(
  value: unknown,
  sourceKind: "database" | "snapshot" | "remote" | "remote-cache" = "snapshot"
): ResearchDashboardDataset {
  const data = parseExperimentExport(value);
  const dataOrigin: ResearchDataOrigin = sourceKind === "database"
    ? "local"
    : sourceKind === "remote"
      ? "online"
      : sourceKind === "remote-cache"
        ? "online_cache"
        : "snapshot";
  const trials = data.trials
    .map((trial) => buildTrial(trial, data, dataOrigin))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const dataQualityIssues = trials.flatMap((trial) => trial.issues);
  const studySessions = data.studySessions
    .map<ResearchStudySessionRecord>((session) => {
      const id = text(session.id);
      const annotation = annotationFor(data, "study_session", id);
      const pairedTrials = trials.filter((trial) => trial.studySessionId === id);
      const firstTrial = pairedTrials.find((trial) => trial.period === 1) || null;
      const secondTrial = pairedTrials.find((trial) => trial.period === 2) || null;
      const comparison = data.sessionComparisons.find(
        (item) => text(item.study_session_id) === id
      ) || null;
      const questionnaireResponses = data.questionnaireResponses.filter(
        (item) => text(item.study_session_id) === id
      );
      const issues: ResearchDataIssue[] = [];
      if (!firstTrial) {
        issues.push(issue(id, "missing_period_1", "缺少第一次体验 Trial", "error"));
      }
      if (!secondTrial && ["period_2", "comparing", "baseline_review", "completed"].includes(text(session.status))) {
        issues.push(issue(id, "missing_period_2", "缺少第二次体验 Trial", "error"));
      }
      const integratedProtocol = usesIntegratedQuestionnaires(text(session.protocol_version));
      const sessionQuestionnairesComplete = ["background", "session_preference", "csi_weighting"].every(
        (instrument) => questionnaireResponses.some((response) => (
          text(response.instrument) === instrument && text(response.status) === "completed"
        ))
      );
      if (text(session.status) === "completed" && !comparison && !integratedProtocol) {
        issues.push(issue(id, "missing_session_comparison", "实验已完成但缺少体验对比", "error"));
      }
      return {
        id,
        dataOrigins: [dataOrigin],
        participantId: text(session.participant_id),
        protocolVersion: text(session.protocol_version),
        sequence: text(session.sequence),
        status: text(session.status),
        currentPeriod: numberOrNull(session.current_period) || 1,
        firstSelectedAudio: recordValue(session.stimulus_x),
        secondSelectedAudio: recordValue(session.stimulus_y),
        selectedMusicianIds: Array.isArray(session.selected_musician_ids)
          ? session.selected_musician_ids.filter((value): value is string => typeof value === "string")
          : [],
        createdAt: text(session.created_at),
        completedAt: text(session.completed_at),
        firstTrial,
        secondTrial,
        comparison,
        questionnaireResponses,
        complete: text(session.status) === "completed"
          && Boolean(firstTrial?.questionnaireComplete)
          && Boolean(secondTrial?.questionnaireComplete)
          && (integratedProtocol ? sessionQuestionnairesComplete : Boolean(comparison)),
        issues,
        annotation,
        analysisEligible: annotationIsAnalysisEligible(annotation),
        trashed: Boolean(annotation.trashedAt),
      };
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  dataQualityIssues.push(...studySessions.flatMap((session) => session.issues));
  const trialById = new Map(trials.map((trial) => [trial.id, trial]));
  const artworks = data.runs.map<ResearchArtworkRecord>((rawRun) => {
    const run = runRecord(rawRun)!;
    const trial = trialById.get(text(rawRun.trial_id))
      || trials.find((candidate) => (
        candidate.coCreatedRun?.id === run.id || candidate.baselineRun?.id === run.id
      ))
      || null;
    const runAnalysis = nested(rawRun, "music_analysis");
    const sourceMetadata = nested(runAnalysis, "sourceMetadata");
    const musicProfile = rawRun.music_profile ?? trial?.musicProfile ?? null;
    const profileAudio = nested(isRecord(musicProfile) ? musicProfile : null, "audio");
    const annotation = annotationFor(data, "generation_run", run.id, trial?.annotation);
    return {
      id: run.id,
      dataOrigins: [dataOrigin],
      trialId: trial?.id || text(rawRun.trial_id),
      studySessionId: trial?.studySessionId || "",
      participantId: trial?.participantId || "",
      period: trial?.period || null,
      condition: trial?.condition || condition(rawRun.condition),
      role: run.role,
      createdAt: run.createdAt,
      musicTitle: trial?.musicTitle
        || text(sourceMetadata?.title)
        || text(profileAudio?.name)
        || "未命名音乐",
      imageUrl: run.imageUrl,
      remoteImageUrl: run.remoteImageUrl,
      prompt: run.prompt,
      negativePrompt: run.negativePrompt,
      imageModel: run.imageModel,
      imageSize: run.imageSize,
      totalMs: run.totalMs,
      musicProfile,
      visualBrief: rawRun.visual_brief ?? trial?.visualBrief ?? null,
      musicianComments: rawRun.musician_comments ?? [],
      promptDirector: run.promptDirector,
      annotation,
      analysisEligible: annotationIsAnalysisEligible(annotation),
      trashed: Boolean(annotation.trashedAt),
      raw: rawRun,
    };
  }).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const protocols = [...new Set(trials.map((trial) => trial.protocolVersion))].sort();
  const eligibleCurrentTrials = trials.filter(
    (trial) => trial.protocolVersion === CURRENT_STUDY_PROTOCOL_VERSION && trial.analysisEligible
  );
  const formalTrials = eligibleCurrentTrials.filter(
    (trial) => trial.annotation.classification === "formal"
  );
  const defaultTrials = formalTrials.length > 0 ? formalTrials : eligibleCurrentTrials;
  return {
    source: {
      kind: sourceKind,
      capturedAt: data.exportedAt,
      schemaVersion: data.schemaVersion,
    },
    currentProtocolVersion: CURRENT_STUDY_PROTOCOL_VERSION,
    protocols,
    summary: summarizeResearchTrials(defaultTrials),
    trials,
    studySessions,
    artworks,
    adminActions: data.adminActions,
    dataQualityIssues,
  };
}

function recordTimestamp(record: ResearchTrialRecord | ResearchStudySessionRecord | ResearchArtworkRecord): number {
  const value = "updatedAt" in record
    ? record.updatedAt || record.createdAt
    : "completedAt" in record
      ? record.completedAt || record.createdAt
      : record.createdAt;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function mergeOrigins(
  left: ResearchDataOrigin[],
  right: ResearchDataOrigin[]
): ResearchDataOrigin[] {
  return [...new Set([...left, ...right])];
}

export function mergeResearchDashboardDatasets(
  datasets: ResearchDashboardDataset[]
): ResearchDashboardDataset {
  const available = datasets.filter(Boolean);
  if (available.length === 0) {
    throw new Error("至少需要一个研究数据集");
  }
  if (available.length === 1) return available[0];

  const trialMap = new Map<string, ResearchTrialRecord>();
  for (const dataset of available) {
    for (const trial of dataset.trials) {
      const existing = trialMap.get(trial.id);
      if (!existing) {
        trialMap.set(trial.id, trial);
        continue;
      }
      const preferred = recordTimestamp(trial) >= recordTimestamp(existing) ? trial : existing;
      trialMap.set(trial.id, {
        ...preferred,
        dataOrigins: mergeOrigins(existing.dataOrigins, trial.dataOrigins),
      });
    }
  }
  const trials = [...trialMap.values()]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const sessionMap = new Map<string, ResearchStudySessionRecord>();
  for (const dataset of available) {
    for (const session of dataset.studySessions) {
      const existing = sessionMap.get(session.id);
      if (!existing) {
        sessionMap.set(session.id, session);
        continue;
      }
      const preferred = recordTimestamp(session) >= recordTimestamp(existing) ? session : existing;
      sessionMap.set(session.id, {
        ...preferred,
        dataOrigins: mergeOrigins(existing.dataOrigins, session.dataOrigins),
      });
    }
  }
  const studySessions = [...sessionMap.values()]
    .map((session) => ({
      ...session,
      firstTrial: session.firstTrial ? trialMap.get(session.firstTrial.id) || session.firstTrial : null,
      secondTrial: session.secondTrial ? trialMap.get(session.secondTrial.id) || session.secondTrial : null,
    }))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const artworkMap = new Map<string, ResearchArtworkRecord>();
  for (const dataset of available) {
    for (const artwork of dataset.artworks) {
      const existing = artworkMap.get(artwork.id);
      if (!existing) {
        artworkMap.set(artwork.id, artwork);
        continue;
      }
      const preferred = recordTimestamp(artwork) >= recordTimestamp(existing) ? artwork : existing;
      artworkMap.set(artwork.id, {
        ...preferred,
        dataOrigins: mergeOrigins(existing.dataOrigins, artwork.dataOrigins),
      });
    }
  }
  const artworks = [...artworkMap.values()]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const currentProtocolVersion = available[0].currentProtocolVersion;
  const eligibleCurrentTrials = trials.filter(
    (trial) => trial.protocolVersion === currentProtocolVersion && trial.analysisEligible
  );
  const formalTrials = eligibleCurrentTrials.filter(
    (trial) => trial.annotation.classification === "formal"
  );
  const currentTrials = formalTrials.length > 0 ? formalTrials : eligibleCurrentTrials;

  return {
    source: {
      kind: "combined",
      capturedAt: available
        .map((dataset) => dataset.source.capturedAt)
        .sort((a, b) => Date.parse(b) - Date.parse(a))[0],
      schemaVersion: Math.max(...available.map((dataset) => dataset.source.schemaVersion)),
    },
    currentProtocolVersion,
    protocols: [...new Set(available.flatMap((dataset) => dataset.protocols))].sort(),
    summary: summarizeResearchTrials(currentTrials),
    trials,
    studySessions,
    artworks,
    adminActions: available.flatMap((dataset) => dataset.adminActions),
    dataQualityIssues: [
      ...trials.flatMap((trial) => trial.issues),
      ...studySessions.flatMap((session) => session.issues),
    ],
  };
}

function csvValue(value: unknown): string {
  let stringValue = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(stringValue)) stringValue = `'${stringValue}`;
  return `"${stringValue.replace(/"/g, '""')}"`;
}

function questionnaireForTrial(
  trial: ResearchTrialRecord,
  instrument: string,
  generationRole?: string
): RawRecord | undefined {
  return trial.questionnaireResponses.find((response) => (
    text(response.instrument) === instrument
    && (!generationRole || text(response.generation_role) === generationRole)
    && text(response.status) === "completed"
  ));
}

function questionnaireForSession(
  session: ResearchStudySessionRecord,
  instrument: string
): RawRecord | undefined {
  return session.questionnaireResponses.find((response) => (
    text(response.instrument) === instrument && text(response.status) === "completed"
  ));
}

export function exportResearchTrialsCsv(trials: ResearchTrialRecord[]): string {
  const headers = [
    "trial_id",
    "data_sources",
    "participant_id",
    "session_id",
    "study_session_id",
    "period",
    "stimulus_id",
    "condition",
    "assignment_method",
    "protocol_version",
    "status",
    "created_at",
    "music_title",
    "audio_source_kind",
    "analysis_mode",
    "co_created_run_id",
    "baseline_run_id",
    "co_created_total_ms",
    "baseline_total_ms",
    "questionnaire_complete",
    "questionnaire_version",
    "csi_total",
    "sus_total",
    "raw_tlx_total",
    "agency_score",
    "ownership_score",
    "manipulation_perspectives_score",
    "manipulation_development_score",
    "co_created_alignment_mean",
    "baseline_alignment_mean",
    "generation_complete",
    "baseline_complete",
    ...LEGACY_ARTWORK_SCORE_FIELDS.map(([field]) => `legacy_${field}`),
    "music_match_choice",
    "imagination_match_choice",
    "overall_choice",
    "comparison_reason",
    ...LEGACY_MANIPULATION_SCORE_FIELDS.map(([field]) => `legacy_${field}`),
    "issue_codes",
  ];
  const lines = trials.map((trial) => {
    const agencyOwnershipMetrics = recordValue(
      questionnaireForTrial(trial, "agency_ownership")?.metrics
    );
    const manipulationMetrics = recordValue(
      questionnaireForTrial(trial, "manipulation_check")?.metrics
    );
    const values: Record<string, unknown> = {
      trial_id: trial.id,
      data_sources: trial.dataOrigins.join("|"),
      participant_id: trial.participantId,
      session_id: trial.sessionId,
      study_session_id: trial.studySessionId,
      period: trial.period,
      stimulus_id: trial.stimulusId,
      condition: trial.condition,
      assignment_method: trial.assignmentMethod,
      protocol_version: trial.protocolVersion,
      status: trial.status,
      created_at: trial.createdAt,
      music_title: trial.musicTitle,
      audio_source_kind: trial.audioSourceKind,
      analysis_mode: trial.analysisMode,
      co_created_run_id: trial.coCreatedRun?.id,
      baseline_run_id: trial.baselineRun?.id,
      co_created_total_ms: trial.coCreatedRun?.totalMs,
      baseline_total_ms: trial.baselineRun?.totalMs,
      questionnaire_complete: trial.questionnaireComplete,
      questionnaire_version: text(trial.questionnaireResponses[0]?.questionnaire_version),
      csi_total: questionnaireForTrial(trial, "csi")?.score_total,
      sus_total: questionnaireForTrial(trial, "sus")?.score_total,
      raw_tlx_total: questionnaireForTrial(trial, "raw_tlx")?.score_total,
      agency_score: agencyOwnershipMetrics?.agency,
      ownership_score: agencyOwnershipMetrics?.ownership,
      manipulation_perspectives_score: manipulationMetrics?.mc_perspectives,
      manipulation_development_score: manipulationMetrics?.mc_development,
      co_created_alignment_mean: questionnaireForTrial(trial, "image_alignment", "co_created")?.score_total,
      baseline_alignment_mean: questionnaireForTrial(trial, "image_alignment", "direct_baseline")?.score_total,
      generation_complete: trial.generationComplete,
      baseline_complete: trial.baselineComplete,
      music_match_choice: trial.comparison?.musicMatchChoice,
      imagination_match_choice: trial.comparison?.imaginationMatchChoice,
      overall_choice: trial.comparison?.overallChoice,
      comparison_reason: trial.comparison?.reason,
      issue_codes: trial.issues.map((item) => item.code).join("|"),
    };
    for (const [field] of LEGACY_ARTWORK_SCORE_FIELDS) {
      values[`legacy_${field}`] = trial.artworkEvaluation?.[field];
    }
    for (const [field] of LEGACY_MANIPULATION_SCORE_FIELDS) {
      values[`legacy_${field}`] = trial.manipulationCheck?.[field];
    }
    return headers.map((header) => csvValue(values[header])).join(",");
  });
  return `\uFEFF${headers.join(",")}\n${lines.join("\n")}\n`;
}

export function exportResearchStudySessionsCsv(
  sessions: ResearchStudySessionRecord[]
): string {
  const headers = [
    "study_session_id",
    "data_sources",
    "participant_id",
    "protocol_version",
    "sequence",
    "status",
    "created_at",
    "completed_at",
    "selected_audio_1_id",
    "selected_audio_1_name",
    "selected_audio_1_source_kind",
    "selected_audio_2_id",
    "selected_audio_2_name",
    "selected_audio_2_source_kind",
    "background_answers_json",
    "period_1_trial_id",
    "period_1_condition",
    "period_1_stimulus_id",
    "period_1_music_title",
    "period_1_questionnaire_complete",
    "period_1_co_created_total_ms",
    "period_1_baseline_total_ms",
    "period_1_csi_total",
    "period_1_sus_total",
    "period_1_raw_tlx_total",
    "period_1_agency_score",
    "period_1_ownership_score",
    "period_1_manipulation_perspectives_score",
    "period_1_manipulation_development_score",
    "period_1_co_created_alignment_mean",
    "period_1_baseline_alignment_mean",
    ...LEGACY_ARTWORK_SCORE_FIELDS.map(([field]) => `period_1_legacy_${field}`),
    ...LEGACY_MANIPULATION_SCORE_FIELDS.map(([field]) => `period_1_legacy_${field}`),
    "period_2_trial_id",
    "period_2_condition",
    "period_2_stimulus_id",
    "period_2_music_title",
    "period_2_questionnaire_complete",
    "period_2_co_created_total_ms",
    "period_2_baseline_total_ms",
    "period_2_csi_total",
    "period_2_sus_total",
    "period_2_raw_tlx_total",
    "period_2_agency_score",
    "period_2_ownership_score",
    "period_2_manipulation_perspectives_score",
    "period_2_manipulation_development_score",
    "period_2_co_created_alignment_mean",
    "period_2_baseline_alignment_mean",
    ...LEGACY_ARTWORK_SCORE_FIELDS.map(([field]) => `period_2_legacy_${field}`),
    ...LEGACY_MANIPULATION_SCORE_FIELDS.map(([field]) => `period_2_legacy_${field}`),
    "expression_support_choice",
    "immersion_choice",
    "creative_freedom_choice",
    "overall_choice",
    "comparison_reason",
    "session_preference",
    "session_preference_reason",
    "csi_weighting_json",
    "session_complete",
    "issue_codes",
  ];

  const trialValues = (
    values: Record<string, unknown>,
    prefix: "period_1" | "period_2",
    trial: ResearchTrialRecord | null
  ) => {
    values[`${prefix}_trial_id`] = trial?.id;
    values[`${prefix}_condition`] = trial?.condition;
    values[`${prefix}_stimulus_id`] = trial?.stimulusId;
    values[`${prefix}_music_title`] = trial?.musicTitle;
    values[`${prefix}_questionnaire_complete`] = trial?.questionnaireComplete;
    values[`${prefix}_co_created_total_ms`] = trial?.coCreatedRun?.totalMs;
    values[`${prefix}_baseline_total_ms`] = trial?.baselineRun?.totalMs;
    values[`${prefix}_csi_total`] = trial ? questionnaireForTrial(trial, "csi")?.score_total : null;
    values[`${prefix}_sus_total`] = trial ? questionnaireForTrial(trial, "sus")?.score_total : null;
    values[`${prefix}_raw_tlx_total`] = trial ? questionnaireForTrial(trial, "raw_tlx")?.score_total : null;
    const agencyOwnership = trial
      ? questionnaireForTrial(trial, "agency_ownership")
      : null;
    const agencyOwnershipMetrics = recordValue(agencyOwnership?.metrics);
    const manipulationMetrics = trial
      ? recordValue(questionnaireForTrial(trial, "manipulation_check")?.metrics)
      : null;
    values[`${prefix}_agency_score`] = agencyOwnershipMetrics?.agency;
    values[`${prefix}_ownership_score`] = agencyOwnershipMetrics?.ownership;
    values[`${prefix}_manipulation_perspectives_score`] = manipulationMetrics?.mc_perspectives;
    values[`${prefix}_manipulation_development_score`] = manipulationMetrics?.mc_development;
    values[`${prefix}_co_created_alignment_mean`] = trial
      ? questionnaireForTrial(trial, "image_alignment", "co_created")?.score_total
      : null;
    values[`${prefix}_baseline_alignment_mean`] = trial
      ? questionnaireForTrial(trial, "image_alignment", "direct_baseline")?.score_total
      : null;
    for (const [field] of LEGACY_ARTWORK_SCORE_FIELDS) {
      values[`${prefix}_legacy_${field}`] = trial?.artworkEvaluation?.[field];
    }
    for (const [field] of LEGACY_MANIPULATION_SCORE_FIELDS) {
      values[`${prefix}_legacy_${field}`] = trial?.manipulationCheck?.[field];
    }
  };

  const lines = sessions.map((session) => {
    const background = questionnaireForSession(session, "background");
    const preference = questionnaireForSession(session, "session_preference");
    const weighting = questionnaireForSession(session, "csi_weighting");
    const preferenceAnswers = isRecord(preference?.answers) ? preference.answers : {};
    const values: Record<string, unknown> = {
      study_session_id: session.id,
      data_sources: session.dataOrigins.join("|"),
      participant_id: session.participantId,
      protocol_version: session.protocolVersion,
      sequence: session.sequence,
      status: session.status,
      created_at: session.createdAt,
      completed_at: session.completedAt,
      selected_audio_1_id: session.firstSelectedAudio?.id,
      selected_audio_1_name: session.firstSelectedAudio?.name,
      selected_audio_1_source_kind: session.firstSelectedAudio?.sourceKind,
      selected_audio_2_id: session.secondSelectedAudio?.id,
      selected_audio_2_name: session.secondSelectedAudio?.name,
      selected_audio_2_source_kind: session.secondSelectedAudio?.sourceKind,
      background_answers_json: JSON.stringify(background?.answers || {}),
      expression_support_choice: session.comparison?.expression_support_choice,
      immersion_choice: session.comparison?.immersion_choice,
      creative_freedom_choice: session.comparison?.creative_freedom_choice,
      overall_choice: session.comparison?.overall_choice,
      comparison_reason: session.comparison?.reason,
      session_preference: preferenceAnswers.SESSION_PREFERENCE,
      session_preference_reason: preferenceAnswers.SESSION_PREFERENCE_REASON,
      csi_weighting_json: JSON.stringify(weighting?.metrics || weighting?.answers || {}),
      session_complete: session.complete,
      issue_codes: [
        ...session.issues,
        ...(session.firstTrial?.issues || []),
        ...(session.secondTrial?.issues || []),
      ].map((item) => item.code).join("|"),
    };
    trialValues(values, "period_1", session.firstTrial);
    trialValues(values, "period_2", session.secondTrial);
    return headers.map((header) => csvValue(values[header])).join(",");
  });

  return `\uFEFF${headers.join(",")}\n${lines.join("\n")}\n`;
}
