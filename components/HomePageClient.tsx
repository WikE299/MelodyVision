"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AudioUploader from "@/components/AudioUploader";
import FlowHeader from "@/components/FlowHeader";
import { audioCatalog, getAudioPlaybackUrl, type AudioCatalogItem } from "@/lib/audio/catalog";
import {
  buildJamendoSearchParams,
  getExternalMusicPlaybackUrl,
  JAMENDO_TRACKS_URL,
  mapJamendoTracks,
  MUSIC_SEARCH_TAG_GROUPS,
  MUSIC_SEARCH_TAGS,
  toggleMusicSearchTagSelection,
  type ExternalMusicResult,
  type JamendoResponse,
} from "@/lib/audio/external-music";
import { analyzeAudioFile } from "@/lib/audio/web-analyzer";
import {
  meydaToDegradedAnalysis,
  profileToCompatibleAnalysis,
  type AudioSourceMetadata,
} from "@/lib/audio/music-profile-adapter";
import {
  requestRemoteMusicProfile,
  requestRichMusicProfile,
  warmRichAnalysisService,
} from "@/lib/audio/rich-analysis-client";
import {
  type AudioSourceKind,
  type InteractiveCondition,
  type StudyAudioChoice,
  type StudyPeriod,
  usesIntegratedQuestionnaires,
} from "@/lib/contracts";
import { getExperimentSessionId } from "@/lib/experiment-session";
import { createStudyTrial } from "@/lib/experiment-trial-client";
import { isAcceptanceMode } from "@/lib/acceptance-runtime";
import {
  createOrRecoverStudySession,
  fetchStudySession,
  saveStudyAudioChoices,
  type StudySessionPayload,
} from "@/lib/experiment-study-client";
import { startConversationSession } from "@/lib/conversation-client";
import { recordExperimentEvent } from "@/lib/experiment-events";
import { useLanguage } from "@/lib/i18n";
import { fetchQuestionnaireProgress } from "@/lib/questionnaire-study-client";
import { getStudyAudioFile, saveStudyAudioFile } from "@/lib/audio/study-audio-store";

type InputMode = "examples" | "search" | "upload";
type ListeningPath = "A" | "B";
type StudyAudioSlot = 0 | 1;

const CONDITION_BY_PATH: Record<ListeningPath, InteractiveCondition> = {
  A: "single_agent",
  B: "multi_agent",
};

interface AudioSelectionContext {
  sourceKind: AudioSourceKind;
  playbackUrl?: string;
  catalogItemId?: string;
  sourceMetadata?: AudioSourceMetadata;
  remoteSourceUrl?: string;
  fileName?: string;
  fileSize?: number;
  studySessionId?: string;
  studyPeriod?: StudyPeriod;
  stimulusId?: string;
}

const COPY = {
  zh: {
    productHint: "选一段声音，在引导中把感受变成画作。",
    pathTitle: "选择你的聆听方式",
    paths: {
      A: {
        title: "聆听路径 A",
        label: "静心聆听",
        description: "逐一聆听，再写下你看见的画面",
      },
      B: {
        title: "聆听路径 B",
        label: "流动聆听",
        description: "在交流中，让画面自然浮现",
      },
    },
    selectedPath: "当前方式",
    changePath: "重新选择",
    audioEntryTitle: "选择一段音乐开始",
    choosePathFirst: "请先选择一条聆听路径。",
    analyzing: "正在分析音乐...",
    wakingAnalyzer: "正在唤醒音乐理解服务...",
    readingAudio: "正在读取音频...",
    extractingFeatures: "正在提取节奏、音色与结构...",
    finishingAnalysis: "正在完成音乐理解，首次分析可能需要约一分钟...",
    analyzeFailed: "音频分析失败，请换一段音频再试。",
    richAnalysisUnavailable: "音乐理解服务暂不可用。请稍后重试，或确认音频分析服务已经启动。",
    exampleFailed: "示例音频加载失败，请稍后再试或上传自己的音频。",
    searchFailed: "音乐搜索失败，请稍后再试。",
    downloadFailed: "音乐下载失败，请换一首或稍后再试。",
    downloadingMusic: "正在缓存音乐",
    preparingMusic: "正在准备…",
    modes: {
      examples: {
        title: "试试示例",
        desc: "没有音频文件也能立刻体验",
      },
      search: {
        title: "搜索音乐",
        desc: "搜索开放授权音乐库",
      },
      upload: {
        title: "上传音频",
        desc: "已有音频文件？从这里开始",
      },
    },
    examplesTitle: "预制示例",
    examplesDesc: "鼠标移到卡片即可试听，喜欢的话直接用它开始完整体验。",
    startWithThis: "用这段开始",
    preview: "试听",
    seconds: "秒",
    tags: "标签",
    source: "来源",
    license: "授权",
    searchIntro: "每组最多选择一个标签，选择后自动更新结果。这里只展示可试听、可下载的开放授权曲目。",
    searchEmpty: "暂时没有匹配结果，可以换个关键词，或改用示例/上传自己的音频。",
    searchIdle: "选择标签后，匹配的音乐会显示在这里。",
    searchLoading: "正在搜索开放音乐库...",
    searchConfigMissing: "搜索音乐需要配置 JAMENDO_CLIENT_ID。示例音乐和上传音频仍可使用。",
    closeAudioPicker: "关闭选曲",
    artist: "艺术家",
    uploadTitle: "已有音频文件？上传自己的音乐",
    studyTitle: "准备进入聆听实验",
    enterStudy: "开始实验",
    participantLabel: "参与者编号",
    participantPlaceholder: "请输入实验编号",
    studyProgress: (period: number) => `第 ${period} / 2 次体验`,
    startStudy: "开始第一次体验",
    continueStudy: "继续下一次体验",
    resumeStudy: "继续当前体验",
    studyCompleted: "本次实验已经完成",
    changeTestParticipant: "更换测试编号",
    changeTestParticipantTitle: "解除当前浏览器绑定，原实验记录仍会保留",
    participantRequired: "请输入参与者编号。",
    studySessionFailed: "实验会话创建失败，请稍后重试。",
    studyStartFailed: "实验已创建，但首段音乐未能启动，请稍后重试。",
    studyMusicTitle: "为两次体验选择音乐",
    studyMusicIntro: "先选好两首不同的音乐，系统会安排它们进入两次聆听体验。",
    studyMusicSlot: (slot: number) => `第 ${slot} 段音乐`,
    studyMusicChoose: "选择到此处",
    studyMusicReplace: "更换",
    studyMusicConfirm: "确认并填写实验前问卷",
    studyMusicRequired: "请先选择两首不同的音乐。",
    studyMusicDuplicate: "两次体验需要选择不同的音乐。",
    studyMusicMissing: "上传的音乐已不在当前浏览器中，请重新选择。",
  },
  en: {
    productHint: "Choose a sound and turn what you hear into an artwork through guided listening.",
    pathTitle: "Choose how you want to listen",
    paths: {
      A: {
        title: "Listening Path A",
        label: "Still Listening",
        description: "Listen one voice at a time, then describe what you see",
      },
      B: {
        title: "Listening Path B",
        label: "Flowing Listening",
        description: "Let the image emerge through conversation",
      },
    },
    selectedPath: "Current path",
    changePath: "Choose again",
    audioEntryTitle: "Choose a piece of music to begin",
    choosePathFirst: "Choose a listening path first.",
    analyzing: "Analyzing your music...",
    wakingAnalyzer: "Waking the music understanding service...",
    readingAudio: "Reading the audio...",
    extractingFeatures: "Extracting rhythm, timbre, and structure...",
    finishingAnalysis: "Finishing the music analysis. The first run may take about a minute...",
    analyzeFailed: "Audio analysis failed. Please try another file.",
    richAnalysisUnavailable: "The music understanding service is unavailable. Please try again after it has started.",
    exampleFailed: "The example audio could not be loaded. Try again later or upload your own audio.",
    searchFailed: "Music search failed. Please try again later.",
    downloadFailed: "Music download failed. Try another track or try again later.",
    downloadingMusic: "Caching music",
    preparingMusic: "Preparing…",
    modes: {
      examples: {
        title: "Try Example",
        desc: "Start instantly without a file",
      },
      search: {
        title: "Search Music",
        desc: "Search open licensed music",
      },
      upload: {
        title: "Upload Audio",
        desc: "Use your own audio file",
      },
    },
    examplesTitle: "Preset Examples",
    examplesDesc: "Hover over a card to preview it, then start with the one you like.",
    startWithThis: "Start with this",
    preview: "Preview",
    seconds: "sec",
    tags: "Tags",
    source: "Source",
    license: "License",
    searchIntro: "Choose up to one tag per group. Results update automatically and include only playable, downloadable tracks.",
    searchEmpty: "No matches yet. Try another keyword, the example, or your own upload.",
    searchIdle: "Choose tags to see matching music here.",
    searchLoading: "Searching the open music library...",
    searchConfigMissing: "Music search requires JAMENDO_CLIENT_ID. Examples and uploads still work.",
    closeAudioPicker: "Close music picker",
    artist: "Artist",
    uploadTitle: "Have an audio file? Upload your own music",
    studyTitle: "Prepare for the listening study",
    enterStudy: "Begin study",
    participantLabel: "Participant ID",
    participantPlaceholder: "Enter the study ID",
    studyProgress: (period: number) => `Experience ${period} of 2`,
    startStudy: "Start the first experience",
    continueStudy: "Continue to the next experience",
    resumeStudy: "Resume this experience",
    studyCompleted: "This study session is complete",
    changeTestParticipant: "Change test ID",
    changeTestParticipantTitle: "Unbind this browser while keeping the existing study record",
    participantRequired: "Enter a participant ID.",
    studySessionFailed: "The study session could not be created. Please try again.",
    studyStartFailed: "The study was created, but the first audio could not start. Please try again.",
    studyMusicTitle: "Choose music for both experiences",
    studyMusicIntro: "Choose two different tracks first. The system will assign them to the two listening experiences.",
    studyMusicSlot: (slot: number) => `Music ${slot}`,
    studyMusicChoose: "Choose here",
    studyMusicReplace: "Replace",
    studyMusicConfirm: "Confirm and complete the pre-study questionnaire",
    studyMusicRequired: "Choose two different tracks first.",
    studyMusicDuplicate: "The two experiences require different tracks.",
    studyMusicMissing: "This uploaded track is no longer available in this browser. Choose it again.",
  },
};

const INPUT_MODES: InputMode[] = ["examples", "search", "upload"];

const FORMAL_STUDY_SESSION_KEYS = [
  "integratedQuestionnairesComplete",
  "studyPeriod",
  "studySession",
  "studySessionId",
  "studyTrial",
  "studyTrialId",
] as const;

function clearFormalStudyClientState() {
  localStorage.removeItem("melodyvisionStudySessionId");
  for (const key of FORMAL_STUDY_SESSION_KEYS) {
    sessionStorage.removeItem(key);
  }
}

function formatDuration(seconds: number) {
  const roundedSeconds = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(roundedSeconds / 60);
  const remainingSeconds = String(roundedSeconds % 60).padStart(2, "0");
  return `${minutes}:${remainingSeconds}`;
}

export default function HomePageClient({ audioLabEnabled = false }: { audioLabEnabled?: boolean }) {
  const router = useRouter();
  const { language } = useLanguage();
  const [studyMode, setStudyMode] = useState<boolean | null>(null);
  const [studyTestControlsEnabled, setStudyTestControlsEnabled] = useState(false);
  const [studyEntryStarted, setStudyEntryStarted] = useState(false);
  const [studyMusicSelectionOpen, setStudyMusicSelectionOpen] = useState(false);
  const [selectedPath, setSelectedPath] = useState<ListeningPath | null>(null);
  const [activeInputMode, setActiveInputMode] = useState<InputMode | null>(null);
  const [selectedSearchTags, setSelectedSearchTags] = useState<string[]>([]);
  const [externalResults, setExternalResults] = useState<ExternalMusicResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchPerformed, setSearchPerformed] = useState(false);
  const [preparingSearchAudio, setPreparingSearchAudio] = useState<{ id: string; progress: number | null } | null>(null);
  const selectedSearchTagsRef = useRef<string[]>([]);
  const searchRequestRef = useRef<AbortController | null>(null);
  const searchAudioDownloadsRef = useRef(new Map<string, Promise<File>>());
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisElapsedSeconds, setAnalysisElapsedSeconds] = useState(0);
  const [analysisServiceReady, setAnalysisServiceReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [participantId, setParticipantId] = useState("");
  const [studyPayload, setStudyPayload] = useState<StudySessionPayload | null>(null);
  const [studySessionLoading, setStudySessionLoading] = useState(false);
  const [studyMusicSelection, setStudyMusicSelection] = useState<[StudyAudioChoice | null, StudyAudioChoice | null]>([null, null]);
  const [activeStudyAudioSlot, setActiveStudyAudioSlot] = useState<StudyAudioSlot>(0);
  const copy = COPY[language];
  const showStudyMusicSelection = studyMusicSelectionOpen && Boolean(studyPayload);
  const showExpandedAudioPicker = activeInputMode === "examples" || activeInputMode === "search";

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const formalStudyRequested = params.get("study") === "1";
      if (!formalStudyRequested) clearFormalStudyClientState();
      setStudyMode(formalStudyRequested);
      setStudyMusicSelectionOpen(params.get("stage") === "music");
      setStudyTestControlsEnabled(
        window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
      );
      const requestedParticipant = params.get("participant")?.trim() || "";
      if (requestedParticipant) setParticipantId(requestedParticipant);
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (studyMode !== true) return;
    const acceptanceMode = isAcceptanceMode();
    const storedStudySessionId = acceptanceMode
      ? sessionStorage.getItem("studySessionId")
      : localStorage.getItem("melodyvisionStudySessionId");
    if (!storedStudySessionId) return;

    let cancelled = false;
    void fetchStudySession(storedStudySessionId)
      .then((payload) => {
        if (cancelled) return;
        setStudyPayload(payload);
        setParticipantId(payload.session.participantId);
        setStudyMusicSelection([payload.session.stimulusX, payload.session.stimulusY]);
        sessionStorage.setItem("studySession", JSON.stringify(payload.session));
      })
      .catch(() => {
        if (!cancelled && !acceptanceMode) localStorage.removeItem("melodyvisionStudySessionId");
      });
    return () => {
      cancelled = true;
    };
  }, [studyMode]);

  const changeTestParticipant = () => {
    if (analyzing || studySessionLoading) return;

    localStorage.removeItem("melodyvisionStudySessionId");
    sessionStorage.clear();

    const url = new URL(window.location.href);
    url.searchParams.delete("participant");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);

    setStudyPayload(null);
    setStudyMusicSelection([null, null]);
    setStudyMusicSelectionOpen(false);
    setParticipantId("");
    setSelectedPath(null);
    setActiveInputMode(null);
    setError(null);
  };

  useEffect(() => {
    let cancelled = false;
    void warmRichAnalysisService()
      .then((ready) => {
        if (!cancelled) setAnalysisServiceReady(ready);
      })
      .catch(() => {
        if (!cancelled) setAnalysisServiceReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!analyzing) return;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setAnalysisElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [analyzing]);

  useEffect(() => {
    if (!showExpandedAudioPicker) return;

    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActiveInputMode(null);
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [showExpandedAudioPicker]);

  const handleFileSelect = async (
    file: File | null,
    context: AudioSelectionContext = { sourceKind: "upload" }
  ) => {
    setAnalysisElapsedSeconds(0);
    setAnalyzing(true);
    setError(null);
    let objectUrl: string | null = null;

    try {
      const params = new URLSearchParams(window.location.search);
      const isStudyMode = params.get("study") === "1";
      if (!isStudyMode && !selectedPath) {
        throw new Error("LISTENING_PATH_REQUIRED");
      }
      if (
        isStudyMode &&
        (!context.studySessionId || !context.studyPeriod || !context.stimulusId)
      ) {
        throw new Error("STUDY_SESSION_REQUIRED");
      }
      const fileName = file?.name || context.fileName || "remote-audio.mp3";
      let fileSize = file?.size || context.fileSize || 0;
      sessionStorage.setItem("audioFileName", fileName);
      sessionStorage.setItem("audioFileSize", String(fileSize));
      if (context.playbackUrl) {
        sessionStorage.setItem("audioSrc", context.playbackUrl);
      } else {
        sessionStorage.removeItem("audioSrc");
      }

      if (file) {
        objectUrl = URL.createObjectURL(file);
        sessionStorage.setItem("audioObjectUrl", objectUrl);
      } else {
        sessionStorage.removeItem("audioObjectUrl");
      }

      const sessionId = await getExperimentSessionId().catch(() => crypto.randomUUID());
      sessionStorage.setItem("experimentSessionId", sessionId);
      const richRequest = {
          sessionId,
          sourceKind: context.sourceKind,
          catalogItemId: context.catalogItemId,
      };
      const richAnalysis = context.remoteSourceUrl
        ? requestRemoteMusicProfile({
            sourceUrl: context.remoteSourceUrl,
            fileName,
          }, richRequest)
        : file
          ? requestRichMusicProfile(file, richRequest)
          : Promise.reject(new Error("Audio source is missing"));
      const [richResult] = await Promise.allSettled([richAnalysis]);
      if (richResult.status === "fulfilled") {
        setAnalysisServiceReady(true);
        fileSize = richResult.value.audio.byteSize || fileSize;
        sessionStorage.setItem("audioFileSize", String(fileSize));
      }
      let realtimeResult: PromiseSettledResult<Awaited<ReturnType<typeof analyzeAudioFile>>> = {
        status: "rejected",
        reason: new Error("Realtime fallback was not requested"),
      };
      if (
        richResult.status === "rejected" &&
        file && !isStudyMode
      ) {
        [realtimeResult] = await Promise.allSettled([analyzeAudioFile(file)]);
      }

      if (realtimeResult.status === "fulfilled") {
        sessionStorage.setItem("realtimeAudioFeatures", JSON.stringify(realtimeResult.value));
      } else {
        sessionStorage.removeItem("realtimeAudioFeatures");
      }

      let analysis;
      if (richResult.status === "fulfilled") {
        sessionStorage.setItem("musicProfile", JSON.stringify(richResult.value));
        sessionStorage.removeItem("audioAnalysisNotice");
        analysis = profileToCompatibleAnalysis(richResult.value, context.sourceMetadata);
      } else if (
        realtimeResult.status === "fulfilled" && !isStudyMode
      ) {
        console.warn("Rich analysis unavailable; using explicit Meyda degraded mode.", richResult.reason);
        sessionStorage.removeItem("musicProfile");
        sessionStorage.setItem("audioAnalysisNotice", "meyda-degraded");
        analysis = meydaToDegradedAnalysis(realtimeResult.value, context.sourceMetadata);
      } else {
        console.error("Rich audio analysis unavailable:", richResult.reason);
        throw new Error("RICH_ANALYSIS_UNAVAILABLE");
      }

      sessionStorage.setItem("musicAnalysis", JSON.stringify(analysis));
      sessionStorage.setItem("audioAnalysisMode", analysis.analysisEngine);

      try {
        const analysisRecord = await fetch("/api/experiment/audio-analysis", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            mode: analysis.analysisEngine,
            sourceKind: context.sourceKind,
            fileName,
            fileSize,
            musicProfile: richResult.status === "fulfilled" ? richResult.value : null,
            compatibilityAnalysis: analysis,
          }),
        });
        if (!analysisRecord.ok) throw new Error(`HTTP ${analysisRecord.status}`);
      } catch {
        console.warn("Audio analysis record was not persisted.");
      }

      if (richResult.status !== "fulfilled") {
        router.push("/select");
        return;
      }

      const trial = await createStudyTrial({
        mode: isStudyMode ? "study" : "demo",
        sessionId,
        participantId: isStudyMode
          ? studyPayload?.session.participantId || participantId || undefined
          : params.get("participant") || undefined,
        musicProfileId: richResult.value.id,
        requestedCondition: !isStudyMode && selectedPath
          ? CONDITION_BY_PATH[selectedPath]
          : undefined,
        studySessionId: context.studySessionId,
        period: context.studyPeriod,
        stimulusId: context.stimulusId,
      });
      sessionStorage.setItem("studyTrial", JSON.stringify(trial));
      sessionStorage.setItem("studyTrialId", trial.id);
      sessionStorage.setItem("interactiveCondition", trial.condition);
      if (trial.studySessionId && trial.period) {
        sessionStorage.setItem("studySessionId", trial.studySessionId);
        sessionStorage.setItem("studyPeriod", String(trial.period));
        if (!isAcceptanceMode()) {
          localStorage.setItem("melodyvisionStudySessionId", trial.studySessionId);
        }
      }
      recordExperimentEvent("condition-assigned", "/", {
        trialId: trial.id,
        condition: trial.condition,
        assignmentMethod: trial.assignmentMethod,
      });
      sessionStorage.setItem("selectedCharacters", "[]");
      sessionStorage.setItem("comments", "{}");
      sessionStorage.removeItem("conversationState");
      sessionStorage.removeItem("facilitatorPlan");
      sessionStorage.removeItem("visualBrief");
      if (trial.studySessionId && trial.period === 2) {
        const updatedStudy = await fetchStudySession(trial.studySessionId);
        setStudyPayload(updatedStudy);
        sessionStorage.setItem("studySession", JSON.stringify(updatedStudy.session));
        const selectedMusicianIds = updatedStudy.session.selectedMusicianIds;
        if (selectedMusicianIds.length === 0) {
          router.push("/select");
          return;
        }
        sessionStorage.setItem("selectedCharacters", JSON.stringify(selectedMusicianIds));
        const conversation = await startConversationSession({
          sessionId,
          trialId: trial.id,
          musicProfileId: richResult.value.id,
          condition: trial.condition,
          selectedMusicianIds,
        });
        sessionStorage.setItem("conversationState", JSON.stringify(conversation.state));
        sessionStorage.setItem("facilitatorPlan", JSON.stringify(conversation.facilitatorPlan));
        router.push("/listen");
        return;
      }
      router.push("/select");
    } catch (err) {
      console.error("Audio analysis failed:", err);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      sessionStorage.removeItem("audioObjectUrl");
      setAnalyzing(false);
      setError(err instanceof Error && err.message === "LISTENING_PATH_REQUIRED"
        ? copy.choosePathFirst
        : err instanceof Error && err.message === "STUDY_SESSION_REQUIRED"
          ? copy.studySessionFailed
        : err instanceof Error && err.message === "RICH_ANALYSIS_UNAVAILABLE"
          ? copy.richAnalysisUnavailable
          : copy.analyzeFailed);
    }
  };

  const chooseStudyAudio = async (choice: StudyAudioChoice, file?: File) => {
    if (studyMusicSelection.some((item, index) => item?.id === choice.id && index !== activeStudyAudioSlot)) {
      setError(copy.studyMusicDuplicate);
      return;
    }
    if (file) await saveStudyAudioFile(choice.id, file);
    setStudyMusicSelection((current) => {
      const next: [StudyAudioChoice | null, StudyAudioChoice | null] = [...current];
      next[activeStudyAudioSlot] = choice;
      return next;
    });
    setActiveStudyAudioSlot(activeStudyAudioSlot === 0 ? 1 : 0);
    setError(null);
  };

  const downloadSearchAudio = async ({
    id,
    title,
    sourceUrl,
    reportProgress = true,
  }: {
    id: string;
    title: string;
    sourceUrl?: string;
    reportProgress?: boolean;
  }): Promise<File> => {
    const downloadResponse = await fetch(getExternalMusicPlaybackUrl(id, sourceUrl));
    if (!downloadResponse.ok) {
      const data = await downloadResponse.json().catch(() => null) as { error?: string } | null;
      throw new Error(data?.error || copy.downloadFailed);
    }

    const contentType = downloadResponse.headers.get("content-type") || "audio/mpeg";
    const totalBytes = Number(downloadResponse.headers.get("content-length") || 0);
    if (!downloadResponse.body) {
      const blob = await downloadResponse.blob();
      if (blob.size < 1024) throw new Error(copy.downloadFailed);
      return new File([blob], `${title}.mp3`, { type: contentType });
    }

    const reader = downloadResponse.body.getReader();
    const chunks: ArrayBuffer[] = [];
    let receivedBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = new Uint8Array(value.byteLength);
      chunk.set(value);
      chunks.push(chunk.buffer);
      receivedBytes += value.byteLength;
      if (reportProgress) {
        setPreparingSearchAudio({
          id,
          progress: totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : null,
        });
      }
    }
    if (receivedBytes < 1024) throw new Error(copy.downloadFailed);
    return new File(chunks, `${title}.mp3`, { type: contentType });
  };

  const ensureSearchAudioFile = async (
    choice: StudyAudioChoice,
    reportProgress: boolean
  ): Promise<File> => {
    const cached = await getStudyAudioFile(choice.id);
    if (cached) return cached;
    const pending = searchAudioDownloadsRef.current.get(choice.id);
    if (pending) return pending;
    if (!choice.catalogItemId) throw new Error("STUDY_SEARCH_AUDIO_MISSING");

    const download = downloadSearchAudio({
      id: choice.catalogItemId,
      title: choice.name,
      sourceUrl: choice.remoteSourceUrl || undefined,
      reportProgress,
    })
      .then(async (file) => {
        await saveStudyAudioFile(choice.id, file);
        return file;
      })
      .finally(() => {
        searchAudioDownloadsRef.current.delete(choice.id);
      });
    searchAudioDownloadsRef.current.set(choice.id, download);
    return download;
  };

  const studyChoiceFromCatalog = (item: AudioCatalogItem): StudyAudioChoice => ({
    id: `preset:${item.id}`,
    sourceKind: "preset",
    name: item.name,
    artist: item.artist,
    tags: item.tags,
    source: item.source,
    sourceUrl: item.sourceUrl,
    playbackUrl: getAudioPlaybackUrl(item),
    catalogItemId: item.id,
    remoteSourceUrl: null,
    fileName: `${item.name}${item.file.match(/\.[a-z0-9]+$/i)?.[0] || ".mp3"}`,
    fileSize: 0,
    mimeType: item.file.endsWith(".ogg") ? "audio/ogg" : "audio/mpeg",
  });

  const studyChoiceFromSearch = (item: ExternalMusicResult): StudyAudioChoice => ({
    id: `search:${item.provider}:${item.id}`,
    sourceKind: "search",
    name: item.title,
    artist: item.artist,
    tags: item.tags,
    source: "Jamendo",
    sourceUrl: item.sourceUrl,
    playbackUrl: getExternalMusicPlaybackUrl(item.id, item.previewUrl),
    catalogItemId: item.id,
    remoteSourceUrl: item.previewUrl,
    fileName: `${item.title}.mp3`,
    fileSize: 0,
    mimeType: "audio/mpeg",
  });

  const chooseSearchedStudyAudio = async (item: ExternalMusicResult) => {
    if (analyzing || preparingSearchAudio) return;
    const choice = studyChoiceFromSearch(item);
    setError(null);
    try {
      await chooseStudyAudio(choice);
      void ensureSearchAudioFile(choice, false).catch((error) => {
        console.warn("Background study music cache failed:", error);
      });
    } catch (err) {
      console.error("Study music cache failed:", err);
      setError(copy.downloadFailed);
    }
  };

  const chooseUploadedStudyAudio = async (file: File) => {
    const choice: StudyAudioChoice = {
      id: `upload:${crypto.randomUUID()}`,
      sourceKind: "upload",
      name: file.name.replace(/\.[^.]+$/, ""),
      artist: copy.uploadTitle,
      tags: [file.name.split(".").pop()?.toUpperCase() || "AUDIO"],
      source: "Participant upload",
      sourceUrl: "",
      playbackUrl: "local-upload",
      catalogItemId: null,
      remoteSourceUrl: null,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || "application/octet-stream",
    };
    await chooseStudyAudio(choice, file);
  };

  const startAssignedStudyAudio = async (payload: StudySessionPayload) => {
    const assignment = payload.assignments.find(
      (item) => item.period === payload.session.currentPeriod
    );
    const choice = assignment?.stimulusId === payload.session.stimulusXId
      ? payload.session.stimulusX
      : payload.session.stimulusY;
    if (!assignment) throw new Error("Assigned study audio is unavailable");
    if (!choice) {
      const legacyPreset = audioCatalog.find((item) => item.id === assignment.stimulusId);
      if (!legacyPreset) throw new Error("Assigned study audio is unavailable");
      await handleCatalogSelect(legacyPreset, {
        studySessionId: payload.session.id,
        studyPeriod: assignment.period,
        stimulusId: assignment.stimulusId,
      });
      return;
    }

    const context: AudioSelectionContext = {
      sourceKind: choice.sourceKind,
      playbackUrl: choice.sourceKind === "upload" ? undefined : choice.playbackUrl,
      catalogItemId: choice.catalogItemId || undefined,
      remoteSourceUrl: choice.remoteSourceUrl || undefined,
      fileName: choice.fileName,
      fileSize: choice.fileSize,
      sourceMetadata: {
        title: choice.name,
        artist: choice.artist,
        tags: choice.tags,
        source: choice.source,
        sourceUrl: choice.sourceUrl,
      },
      studySessionId: payload.session.id,
      studyPeriod: assignment.period,
      stimulusId: assignment.stimulusId,
    };

    if (choice.sourceKind === "preset") {
      const item = audioCatalog.find((candidate) => candidate.id === choice.catalogItemId);
      if (!item) throw new Error("Preset audio is unavailable");
      await handleCatalogSelect(item, {
        studySessionId: payload.session.id,
        studyPeriod: assignment.period,
        stimulusId: assignment.stimulusId,
      });
      return;
    }
    if (choice.sourceKind === "upload") {
      const file = await getStudyAudioFile(choice.id);
      if (!file) throw new Error("STUDY_UPLOAD_MISSING");
      await handleFileSelect(file, context);
      return;
    }
    if (choice.sourceKind === "search") {
      setPreparingSearchAudio({ id: choice.catalogItemId || choice.id, progress: 0 });
      try {
        try {
          const file = await ensureSearchAudioFile(choice, true);
          await handleFileSelect(file, {
            ...context,
            playbackUrl: choice.playbackUrl,
            remoteSourceUrl: undefined,
            fileSize: file.size,
          });
        } catch (cacheError) {
          if (!choice.remoteSourceUrl) throw cacheError;
          console.warn("Local search-audio cache unavailable; using remote analysis.", cacheError);
          await handleFileSelect(null, {
            ...context,
            playbackUrl: choice.playbackUrl,
            remoteSourceUrl: choice.remoteSourceUrl,
          });
        }
      } finally {
        setPreparingSearchAudio(null);
      }
      return;
    }
    await handleFileSelect(null, context);
  };

  const confirmStudyMusic = async () => {
    if (!studyPayload || !studyMusicSelection[0] || !studyMusicSelection[1]) {
      setError(copy.studyMusicRequired);
      return;
    }
    if (studyMusicSelection[0].id === studyMusicSelection[1].id) {
      setError(copy.studyMusicDuplicate);
      return;
    }
    setStudySessionLoading(true);
    setError(null);
    try {
      const updated = await saveStudyAudioChoices(
        studyPayload.session.id,
        studyMusicSelection[0],
        studyMusicSelection[1]
      );
      setStudyPayload(updated);
      sessionStorage.setItem("studySession", JSON.stringify(updated.session));
      router.push("/study/questionnaire");
    } catch (studyError) {
      setError(studyError instanceof Error && studyError.message === "STUDY_UPLOAD_MISSING"
        ? copy.studyMusicMissing
        : copy.studyStartFailed);
    } finally {
      setStudySessionLoading(false);
    }
  };

  const handleCatalogSelect = async (
    item: AudioCatalogItem,
    studyContext?: Pick<
      AudioSelectionContext,
      "studySessionId" | "studyPeriod" | "stimulusId"
    >
  ) => {
    if (analyzing) return;
    setAnalysisElapsedSeconds(0);
    setAnalyzing(true);
    setError(null);

    try {
      const res = await fetch(item.file);
      if (!res.ok) throw new Error(`Failed to load ${item.file}`);
      const blob = await res.blob();
      const extension = item.file.split("?")[0].match(/\.[a-z0-9]+$/i)?.[0] ?? ".mp3";
      const file = new File([blob], `${item.name}${extension}`, { type: blob.type || "audio/mpeg" });
      await handleFileSelect(file, {
        sourceKind: "preset",
        playbackUrl: getAudioPlaybackUrl(item),
        catalogItemId: item.id,
        sourceMetadata: {
          title: item.name,
          artist: item.artist,
          tags: item.tags,
          source: item.source,
          sourceUrl: item.sourceUrl,
        },
        ...studyContext,
      });
    } catch (err) {
      console.error("Preset audio failed:", err);
      setAnalyzing(false);
      setError(copy.exampleFailed);
    }
  };

  const toggleSearchTag = (tagId: string) => {
    const nextTags = toggleMusicSearchTagSelection(selectedSearchTagsRef.current, tagId);
    selectedSearchTagsRef.current = nextTags;
    setSelectedSearchTags(nextTags);
    void handleMusicSearch(nextTags);
  };

  const handleMusicSearch = async (tagIds: string[]) => {
    searchRequestRef.current?.abort();
    if (tagIds.length === 0) {
      searchRequestRef.current = null;
      setSearchLoading(false);
      setSearchPerformed(false);
      setExternalResults([]);
      setError(null);
      return;
    }

    const controller = new AbortController();
    searchRequestRef.current = controller;
    setSearchLoading(true);
    setSearchPerformed(true);
    setExternalResults([]);
    setError(null);

    try {
      const params = new URLSearchParams();
      params.set("tags", tagIds.join(","));

      const res = await fetch(`/api/music/search?${params.toString()}`, {
        signal: controller.signal,
      });
      const data = await res.json() as {
        error?: string;
        clientId?: string;
        results?: ExternalMusicResult[];
      };
      if (!res.ok) {
        throw new Error(data.error || copy.searchFailed);
      }

      let results = Array.isArray(data.results) ? data.results : [];
      if (results.length === 0 && data.clientId) {
        const directParams = buildJamendoSearchParams({ clientId: data.clientId, tagIds });
        const directResponse = await fetch(`${JAMENDO_TRACKS_URL}?${directParams.toString()}`, {
          headers: { Accept: "application/json" },
          cache: "no-store",
          signal: controller.signal,
        });
        if (!directResponse.ok) throw new Error(copy.searchFailed);
        const directData = await directResponse.json() as JamendoResponse;
        if (directData.headers?.status && directData.headers.status !== "success") {
          throw new Error(directData.headers.error_message || copy.searchFailed);
        }
        results = mapJamendoTracks(directData)
          .filter((item) => item.downloadable)
          .slice(0, 10);
      }

      setExternalResults(results);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      console.error("Music search failed:", err);
      setExternalResults([]);
      const message = err instanceof Error && err.message.includes("JAMENDO_CLIENT_ID")
        ? copy.searchConfigMissing
        : copy.searchFailed;
      setError(message);
    } finally {
      if (searchRequestRef.current === controller) {
        searchRequestRef.current = null;
        setSearchLoading(false);
      }
    }
  };

  const handleExternalSelect = async (item: ExternalMusicResult) => {
    if (analyzing) return;
    setAnalysisElapsedSeconds(0);
    setAnalyzing(true);
    setError(null);

    try {
      await handleFileSelect(null, {
        sourceKind: "search",
        fileName: `${item.title}.mp3`,
        playbackUrl: getExternalMusicPlaybackUrl(item.id, item.previewUrl),
        remoteSourceUrl: item.previewUrl,
        catalogItemId: item.id,
        sourceMetadata: {
          title: item.title,
          artist: item.artist,
          tags: item.tags,
          source: "Jamendo",
          sourceUrl: item.sourceUrl,
        },
      });
    } catch (err) {
      console.error("External music download failed:", err);
      setAnalyzing(false);
      setError(copy.downloadFailed);
    }
  };

  const selectCatalogFromPicker = (item: AudioCatalogItem) => {
    setActiveInputMode(null);
    if (studyMode === true) {
      void chooseStudyAudio(studyChoiceFromCatalog(item));
      return;
    }
    void handleCatalogSelect(item);
  };

  const selectExternalFromPicker = (item: ExternalMusicResult) => {
    setActiveInputMode(null);
    if (studyMode === true) {
      void chooseSearchedStudyAudio(item);
      return;
    }
    void handleExternalSelect(item);
  };

  const beginOrResumeStudy = async () => {
    if (analyzing || studySessionLoading) return;
    const normalizedParticipantId = participantId.trim();
    if (!studyPayload && !normalizedParticipantId) {
      setError(copy.participantRequired);
      return;
    }

    setStudySessionLoading(true);
    setError(null);
    let sessionCreated = Boolean(studyPayload);
    try {
      let payload = studyPayload;
      if (!payload) {
        const deviceSessionId = await getExperimentSessionId();
        payload = await createOrRecoverStudySession({
          participantId: normalizedParticipantId,
          deviceSessionId,
        });
        sessionCreated = true;
        setStudyPayload(payload);
        if (!isAcceptanceMode()) {
          localStorage.setItem("melodyvisionStudySessionId", payload.session.id);
        }
        sessionStorage.setItem("studySession", JSON.stringify(payload.session));
      }
      sessionStorage.setItem("studySessionId", payload.session.id);
      if (usesIntegratedQuestionnaires(payload.session.protocolVersion)) {
        const questionnairePayload = await fetchQuestionnaireProgress(payload.session.id);
        if (
          questionnairePayload.progress.nextAction === "questionnaire" ||
          questionnairePayload.progress.nextAction === "wait_baseline"
        ) {
          router.push("/study/questionnaire");
          return;
        }
        if (questionnairePayload.progress.nextAction === "select_music") {
          setStudyMusicSelectionOpen(true);
          return;
        }
        if (questionnairePayload.progress.nextAction === "complete") {
          sessionStorage.setItem("integratedQuestionnairesComplete", payload.session.id);
        }
      }
      if (
        payload.session.status === "completed" ||
        payload.session.status === "comparing" ||
        payload.session.status === "baseline_review"
      ) {
        const latest = payload.periodResults.find((item) => item.trial.period === 2)
          || payload.periodResults.at(-1);
        if (latest?.coCreated?.imageUrl) {
          sessionStorage.setItem("studyTrial", JSON.stringify(latest.trial));
          sessionStorage.setItem("studyTrialId", latest.trial.id);
          sessionStorage.setItem("interactiveCondition", latest.trial.condition);
          sessionStorage.setItem("generatedImageUrl", latest.coCreated.imageUrl);
          sessionStorage.setItem("generatedImagePrompt", latest.coCreated.prompt || "");
          sessionStorage.setItem("audioSrc", latest.audioUrl);
          sessionStorage.setItem("audioFileName", latest.musicName);
          sessionStorage.setItem("imageGenerationMeta", JSON.stringify({
            runId: latest.coCreated.runId,
            trialId: latest.trial.id,
          }));
        }
        router.push("/result");
        return;
      }

      const currentPeriodResult = payload.periodResults.find(
        (item) => item.trial.period === payload!.session.currentPeriod
      );
      if (currentPeriodResult?.musicProfile) {
        const currentAssignment = payload.assignments.find(
          (item) => item.period === payload!.session.currentPeriod
        );
        const currentAudioChoice = currentAssignment?.stimulusId === payload.session.stimulusXId
          ? payload.session.stimulusX
          : payload.session.stimulusY;
        const selectedMusicianIds = payload.session.selectedMusicianIds;
        sessionStorage.setItem("studySession", JSON.stringify(payload.session));
        sessionStorage.setItem("studyTrial", JSON.stringify(currentPeriodResult.trial));
        sessionStorage.setItem("studyTrialId", currentPeriodResult.trial.id);
        sessionStorage.setItem("studySessionId", payload.session.id);
        sessionStorage.setItem("studyPeriod", String(currentPeriodResult.trial.period || 1));
        sessionStorage.setItem("interactiveCondition", currentPeriodResult.trial.condition);
        sessionStorage.setItem("experimentSessionId", currentPeriodResult.trial.sessionId);
        if (currentAudioChoice?.sourceKind === "upload") {
          const storedFile = await getStudyAudioFile(currentAudioChoice.id);
          if (!storedFile) throw new Error("STUDY_UPLOAD_MISSING");
          const objectUrl = URL.createObjectURL(storedFile);
          sessionStorage.setItem("audioObjectUrl", objectUrl);
          sessionStorage.setItem("audioSrc", objectUrl);
        } else {
          sessionStorage.setItem("audioSrc", currentPeriodResult.audioUrl);
        }
        sessionStorage.setItem("audioFileName", currentPeriodResult.musicName);
        sessionStorage.setItem("musicProfile", JSON.stringify(currentPeriodResult.musicProfile));
        sessionStorage.setItem(
          "musicAnalysis",
          JSON.stringify(currentPeriodResult.compatibilityAnalysis || {})
        );
        sessionStorage.setItem("selectedCharacters", JSON.stringify(selectedMusicianIds));

        if (currentPeriodResult.coCreated?.imageUrl) {
          sessionStorage.setItem("generatedImageUrl", currentPeriodResult.coCreated.imageUrl);
          sessionStorage.setItem("generatedImagePrompt", currentPeriodResult.coCreated.prompt || "");
          sessionStorage.setItem("imageGenerationMeta", JSON.stringify({
            runId: currentPeriodResult.coCreated.runId,
            trialId: currentPeriodResult.trial.id,
          }));
          router.push("/result");
          return;
        }

        if (currentPeriodResult.conversationState) {
          sessionStorage.setItem(
            "conversationState",
            JSON.stringify(currentPeriodResult.conversationState)
          );
          sessionStorage.setItem(
            "facilitatorPlan",
            JSON.stringify(currentPeriodResult.facilitatorPlan)
          );
          if (currentPeriodResult.visualBrief) {
            sessionStorage.setItem(
              "visualBrief",
              JSON.stringify(currentPeriodResult.visualBrief)
            );
          }
          sessionStorage.setItem("comments", JSON.stringify(
            Object.fromEntries(
              currentPeriodResult.conversationState.messages
                .filter((message) => message.role === "musician" || message.role === "guide")
                .map((message) => [message.speakerId, message.content])
            )
          ));
          router.push("/listen");
          return;
        }

        if (selectedMusicianIds.length > 0) {
          const conversation = await startConversationSession({
            sessionId: currentPeriodResult.trial.sessionId,
            trialId: currentPeriodResult.trial.id,
            musicProfileId: currentPeriodResult.musicProfile.id,
            condition: currentPeriodResult.trial.condition,
            selectedMusicianIds,
          });
          sessionStorage.setItem("conversationState", JSON.stringify(conversation.state));
          sessionStorage.setItem("facilitatorPlan", JSON.stringify(conversation.facilitatorPlan));
          router.push("/listen");
          return;
        }

        router.push("/select");
        return;
      }

      await startAssignedStudyAudio(payload);
    } catch (studyError) {
      console.error("Study start failed:", studyError);
      setAnalyzing(false);
      setError(studyError instanceof Error && studyError.message === "STUDY_UPLOAD_MISSING"
        ? copy.studyMusicMissing
        : sessionCreated ? copy.studyStartFailed : copy.studySessionFailed);
    } finally {
      setStudySessionLoading(false);
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#15111c] text-[#f8dfbb]">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_52%,rgba(255,176,86,0.28),transparent_26%),radial-gradient(circle_at_18%_85%,rgba(255,183,92,0.2),transparent_20%),linear-gradient(135deg,#191526_0%,#302638_44%,#12111b_100%)]" />
      <div className="absolute inset-0 opacity-45 [background-image:linear-gradient(115deg,rgba(255,255,255,0.08)_1px,transparent_1px),linear-gradient(25deg,rgba(255,255,255,0.04)_1px,transparent_1px)] [background-size:180px_180px,220px_220px]" />
      <div className="absolute left-[6%] top-[20%] h-24 w-24 rotate-45 border border-white/8 bg-white/5" />
      <div className="absolute right-[4%] top-[18%] h-32 w-32 rotate-12 border border-white/8 bg-white/5" />
      <div className="absolute bottom-[9%] left-[3%] h-28 w-28 rotate-12 border border-white/8 bg-black/20" />

      <div className="relative z-10 flex min-h-screen flex-col px-4 py-3 lg:px-6 lg:py-4 2xl:px-14 2xl:py-6">
        <FlowHeader
          activeStep={1}
          utilityLink={audioLabEnabled
            ? { href: "/audio-lab", label: "Audio Lab" }
            : undefined}
          studyStage={studyMode === true
            ? studyPayload?.session.currentPeriod === 2
              ? "experience_2"
              : studyPayload?.session.currentPeriod === 1 && studyPayload.session.firstTrialId
                ? "experience_1"
                : "preparation"
            : undefined}
        />

        <section className="relative mt-2 flex flex-1 items-center justify-center rounded-[42px] border border-[#9f6f45]/75 bg-[#261f2a]/45 px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] sm:px-10">
          <div className="absolute inset-0 overflow-hidden rounded-[42px]">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_34%,rgba(255,211,138,0.28),transparent_22%),radial-gradient(circle_at_50%_76%,rgba(255,167,77,0.2),transparent_30%),linear-gradient(180deg,rgba(30,25,38,0.08),rgba(18,15,27,0.42))]" />
            <div className="absolute left-[8%] right-[8%] top-[44%] h-px bg-[#f0b45e]/18" />
            <div className="absolute left-[13%] right-[13%] top-[42%] flex h-32 items-end justify-center gap-1 opacity-70">
              {Array.from({ length: 90 }).map((_, index) => (
                <span
                  key={index}
                  className="w-1 rounded-full bg-[#ffc268]"
                  style={{
                    height: `${(10 + Math.abs(Math.sin(index * 0.2)) * 82).toFixed(2)}px`,
                    opacity: (0.18 + Math.abs(Math.sin(index * 0.24)) * 0.52).toFixed(3),
                  }}
                />
              ))}
            </div>
            {["♪", "♫", "♪", "♬", "♪", "♫"].map((note, index) => (
              <span
                key={`${note}-${index}`}
                className="absolute text-4xl text-[#eaa957]/55"
                style={{
                  left: `${12 + index * 14}%`,
                  top: `${20 + (index % 3) * 13}%`,
                }}
              >
                {note}
              </span>
            ))}
            <div className="absolute left-[8%] top-[22%] h-36 w-36 rotate-45 border border-white/8 bg-white/5" />
            <div className="absolute right-[9%] top-[20%] h-28 w-28 rotate-12 border border-[#f8c078]/15 bg-[#e5a760]/10" />
            <div className="absolute bottom-[6%] left-[12%] h-24 w-24 rotate-12 border border-white/8 bg-black/18" />
            <div className="absolute bottom-[12%] right-[12%] h-20 w-20 rotate-45 border border-[#efb263]/12 bg-black/18" />
          </div>

          <div className="relative flex min-h-[550px] w-full max-w-[1240px] flex-col items-center justify-end">
            <div className="absolute top-1 h-[430px] w-[760px] rounded-full bg-[#ffbd68]/16 blur-3xl" />
            <div className="absolute top-[58px] h-[300px] w-[940px] rounded-[50%] border border-[#f3b66e]/12 bg-[#7d604a]/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]" />
            <div className="absolute top-[100px] h-[380px] w-[980px] rounded-[50%] bg-[radial-gradient(ellipse_at_center,rgba(255,194,106,0.18),rgba(128,88,67,0.14)_44%,transparent_72%)]" />
            <div className="group/crystal absolute top-[-18px] w-[610px] cursor-default opacity-95 drop-shadow-[0_34px_76px_rgba(0,0,0,0.36)]">
              <div className="absolute left-1/2 top-[14%] h-[360px] w-[360px] -translate-x-1/2 rounded-full border border-[#ffd98b]/0 bg-[#ffbf68]/0 opacity-0 blur-[1px] transition-all duration-500 group-hover/crystal:border-[#ffd98b]/55 group-hover/crystal:bg-[#ffbf68]/10 group-hover/crystal:opacity-100" />
              <div className="absolute left-1/2 top-[28%] h-[260px] w-[360px] -translate-x-1/2 rounded-[50%] bg-[#ffd27a]/0 blur-3xl transition-all duration-500 group-hover/crystal:bg-[#ffd27a]/22" />
                <Image
                  src="/stage-gem-transparent.webp"
                  alt=""
                  width={1254}
                  height={1254}
                  priority
                  unoptimized
                  className="relative h-auto w-full transition duration-500 group-hover/crystal:scale-[1.012] group-hover/crystal:brightness-110 group-hover/crystal:drop-shadow-[0_0_38px_rgba(255,213,126,0.5)]"
                />
            </div>
            <div className="absolute top-[388px] h-[126px] w-[820px] rounded-[50%] border border-[#e1a763]/35 bg-[#85664d]/36 shadow-[0_30px_90px_rgba(0,0,0,0.4)]" />
            <div className="absolute top-[418px] h-[68px] w-[720px] rounded-[50%] bg-[#f5b75e]/18 blur-md" />
            <div className={`relative z-10 w-full pb-2 ${showStudyMusicSelection ? "max-w-[1120px]" : "max-w-[820px]"}`}>
              {!showStudyMusicSelection && (
                <p className="mb-4 text-center text-sm font-medium text-[#ffe7bd]/95 drop-shadow-[0_2px_5px_rgba(17,12,20,0.92)]">{copy.productHint}</p>
              )}
              {studyMode === false && !selectedPath && (
                <div className="mb-3">
                  <p className="text-center font-serif text-2xl font-semibold text-[#ffe5bd] drop-shadow-[0_2px_5px_rgba(17,12,20,0.92)]">{copy.pathTitle}</p>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    {(["A", "B"] as ListeningPath[]).map((path) => {
                      const pathCopy = copy.paths[path];
                      return (
                        <button
                          key={path}
                          type="button"
                          disabled={analyzing}
                          onClick={() => {
                            setSelectedPath(path);
                            setActiveInputMode(null);
                            sessionStorage.setItem("listeningPath", path);
                            sessionStorage.setItem("interactiveCondition", CONDITION_BY_PATH[path]);
                          }}
                          className="group min-h-[118px] border border-[#d7a66d]/40 bg-[#211c27]/82 px-3 py-3 text-left text-[#d6bd9f] transition hover:-translate-y-1 hover:border-[#ffd083]/76 hover:bg-[#352936] hover:shadow-[0_18px_40px_rgba(0,0,0,0.28)] sm:px-6 sm:py-4"
                        >
                          <span className="block text-xs font-semibold text-[#d6ae7f]">{pathCopy.title}</span>
                          <span className="mt-1 block text-base font-semibold text-[#ffe5bd] sm:text-lg">{pathCopy.label}</span>
                          <span className="mt-2 block text-[11px] leading-relaxed text-current/72 sm:text-xs">{pathCopy.description}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {studyMode === true && !showStudyMusicSelection && (
                <div className="mx-auto w-full max-w-[620px] border border-[#d7a66d]/42 bg-[#211c27]/88 px-6 py-5 shadow-[0_20px_60px_rgba(0,0,0,0.3)] backdrop-blur">
                  <div className="flex items-start justify-between gap-5 border-b border-[#d7a66d]/24 pb-4">
                    <div>
                      <p className="font-serif text-2xl font-semibold text-[#ffe5bd]">{copy.studyTitle}</p>
                    </div>
                    {studyPayload && (
                      <span className="shrink-0 border border-[#e2b273]/40 bg-[#3a2c34] px-3 py-1.5 text-xs font-semibold text-[#ffe1b2]">
                        {copy.studyProgress(studyPayload.session.currentPeriod)}
                      </span>
                    )}
                  </div>

                  {!studyEntryStarted ? (
                    <button
                      type="button"
                      onClick={() => {
                        setStudyEntryStarted(true);
                        setError(null);
                      }}
                      className="mt-5 flex h-14 w-full items-center justify-center gap-3 border border-[#ffd083] bg-[#ffd083] px-5 text-base font-semibold text-[#2c2028] shadow-[0_0_30px_rgba(255,194,103,0.26)] transition hover:bg-[#ffe0a6]"
                    >
                      <span>{copy.enterStudy}</span>
                      <span aria-hidden>→</span>
                    </button>
                  ) : (
                    <>
                      <div className="mt-4">
                        <div className="mb-1.5 flex items-center justify-between gap-4 text-xs text-[#c6a989]">
                          <span>{copy.participantLabel}</span>
                          {studyTestControlsEnabled && studyPayload && (
                            <button
                              type="button"
                              onClick={changeTestParticipant}
                              disabled={analyzing || studySessionLoading}
                              title={copy.changeTestParticipantTitle}
                              className="border-b border-[#c99a68]/55 pb-0.5 text-[#e6bd8f] transition hover:border-[#ffd083] hover:text-[#ffe2b6] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {copy.changeTestParticipant}
                            </button>
                          )}
                        </div>
                        <input
                          autoFocus
                          aria-label={copy.participantLabel}
                          value={participantId}
                          onChange={(event) => setParticipantId(event.target.value)}
                          disabled={Boolean(studyPayload) || analyzing || studySessionLoading}
                          placeholder={copy.participantPlaceholder}
                          className="h-12 w-full border border-[#c99a68]/45 bg-[#16121d]/88 px-4 text-sm text-[#ffe8c8] outline-none transition placeholder:text-[#8f7864] focus:border-[#ffd083] disabled:cursor-not-allowed disabled:opacity-70"
                        />
                      </div>

                      {studyPayload?.session.status === "completed" ? (
                        <p className="mt-5 border border-[#8fb58b]/38 bg-[#26342b]/70 px-4 py-3 text-center text-sm text-[#cce6c8]">
                          {copy.studyCompleted}
                        </p>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void beginOrResumeStudy()}
                          disabled={analyzing || studySessionLoading}
                          className="mt-5 flex h-14 w-full items-center justify-center gap-3 border border-[#ffd083] bg-[#ffd083] px-5 text-base font-semibold text-[#2c2028] shadow-[0_0_30px_rgba(255,194,103,0.26)] transition hover:bg-[#ffe0a6] disabled:cursor-not-allowed disabled:opacity-55"
                        >
                          <span>
                            {studyPayload
                              ? studyPayload.session.status === "between_periods"
                                ? copy.continueStudy
                                : copy.resumeStudy
                              : copy.startStudy}
                          </span>
                          <span aria-hidden>→</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
              {studyMode === true && showStudyMusicSelection && (
                <div className="mb-2 w-full border border-[#d7a66d]/42 bg-[#211c27]/88 px-4 py-2.5 shadow-[0_20px_60px_rgba(0,0,0,0.3)] backdrop-blur">
                  <div className="flex items-end justify-between gap-5 border-b border-[#d7a66d]/24 pb-3">
                    <div>
                      <p className="font-serif text-xl font-semibold text-[#ffe5bd]">{copy.studyMusicTitle}</p>
                      <p className="mt-1 text-xs text-[#c6a989]">{copy.studyMusicIntro}</p>
                    </div>
                    <span className="shrink-0 text-xs text-[#d6ae7f]">
                      {studyMusicSelection.filter(Boolean).length} / 2
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-3">
                    {studyMusicSelection.map((choice, index) => {
                      const active = activeStudyAudioSlot === index;
                      return (
                        <button
                          key={index}
                          type="button"
                          onClick={() => setActiveStudyAudioSlot(index as StudyAudioSlot)}
                          className={`min-h-[58px] border px-4 py-1.5 text-left transition ${
                            active
                              ? "border-[#ffd083] bg-[#4b3540] shadow-[0_0_24px_rgba(255,194,103,0.2)]"
                              : "border-[#d7a66d]/32 bg-[#17131c]/62 hover:border-[#ffd083]/58"
                          }`}
                        >
                          <span className="text-[10px] text-[#b99978]">{copy.studyMusicSlot(index + 1)}</span>
                          {choice ? (
                            <span className="mt-1 flex items-center justify-between gap-3">
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-semibold text-[#ffe3bd]">{choice.name}</span>
                                <span className="block truncate text-[11px] text-[#bfa185]">{choice.artist}</span>
                              </span>
                              <span className="shrink-0 text-[11px] text-[#e6bd8f]">{copy.studyMusicReplace}</span>
                            </span>
                          ) : (
                            <span className="mt-2 block text-sm text-[#ddc2a4]">{copy.studyMusicChoose}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {((studyMode === false && selectedPath) || (studyMode === true && showStudyMusicSelection)) && (
                <>
                {studyMode === false && selectedPath && (
                <div className="mb-3 flex items-center justify-between border-b border-[#d7a66d]/28 pb-2">
                  <div>
                    <span className="text-[10px] text-[#aa8b6d]">{copy.selectedPath}</span>
                    <p className="text-sm font-semibold text-[#ffe2b6]">
                      {copy.paths[selectedPath].title} · {copy.paths[selectedPath].label}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={() => {
                      setSelectedPath(null);
                      setActiveInputMode(null);
                      sessionStorage.removeItem("listeningPath");
                      sessionStorage.removeItem("interactiveCondition");
                    }}
                    className="border-b border-[#b98b61]/52 pb-0.5 text-xs text-[#d2b08d] transition hover:border-[#ffd083] hover:text-[#ffe2b6]"
                  >
                    {copy.changePath}
                  </button>
                </div>
                )}
              <p className="mb-2 text-center text-xs text-[#d8bb9a]">{copy.audioEntryTitle}</p>
              <div className={`grid grid-cols-3 ${studyMusicSelectionOpen ? "gap-2" : "gap-3"}`}>
                {INPUT_MODES.map((mode) => {
                  const active = activeInputMode === mode;
                  const modeCopy = copy.modes[mode];
                  return (
                    <button
                      key={mode}
                      type="button"
                      data-input-mode={mode}
                      disabled={analyzing}
                      aria-expanded={active}
                      aria-haspopup={mode === "examples" || mode === "search" ? "dialog" : undefined}
                      onClick={() => setActiveInputMode((current) => (current === mode ? null : mode))}
                      className={`relative rounded-[20px] border px-2 text-left transition sm:px-5 ${
                        active
                          ? "border-[#ffd083] bg-[#4e382f]/92 text-[#fff1d5] shadow-[0_0_34px_rgba(255,194,103,0.38)]"
                          : "border-[#d7a66d]/40 bg-[#211c27]/74 text-[#d6bd9f] hover:border-[#ffd083]/70 hover:bg-[#302737]"
                      } ${studyMode === true && showStudyMusicSelection ? "min-h-[62px] py-2" : "min-h-[86px] py-3 sm:py-4"} ${analyzing ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
                    >
                      <span className="block text-base font-semibold leading-tight">{modeCopy.title}</span>
                      <span className="mt-1 block text-xs leading-snug text-current/70">{modeCopy.desc}</span>
                    </button>
                  );
                })}
              </div>

              {activeInputMode === "upload" && (
                <div className="mt-2 rounded-[20px] border border-[#d0a06c]/44 bg-[#211b25]/84 p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_18px_58px_rgba(0,0,0,0.28)] backdrop-blur">
                  <p className="mb-3 text-center text-sm text-[#ffe0ad]/80">{copy.uploadTitle}</p>
                  <AudioUploader
                    onFileSelect={(file) => studyMode === true
                      ? void chooseUploadedStudyAudio(file)
                      : void handleFileSelect(file)}
                    disabled={analyzing}
                    language={language}
                  />
                </div>
              )}
              {studyMode === true && showStudyMusicSelection && (
                <button
                  type="button"
                  onClick={() => void confirmStudyMusic()}
                  disabled={studySessionLoading || !studyMusicSelection[0] || !studyMusicSelection[1]}
                  className="mt-3 flex h-12 w-full items-center justify-center gap-3 border border-[#ffd083] bg-[#ffd083] px-5 text-sm font-semibold text-[#2c2028] shadow-[0_0_28px_rgba(255,194,103,0.24)] transition hover:bg-[#ffe0a6] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span>{copy.studyMusicConfirm}</span>
                  <span aria-hidden>→</span>
                </button>
              )}
                </>
              )}

              {error && <p className="mt-3 text-center text-sm text-[#ffd2c7]">{error}</p>}
            </div>
          </div>
        </section>

        {showExpandedAudioPicker && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c0910]/82 p-3 backdrop-blur-md sm:p-6"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setActiveInputMode(null);
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="audio-picker-title"
              className="flex h-[min(86vh,800px)] w-full max-w-[1240px] flex-col overflow-hidden border border-[#d4a064]/55 bg-[#1c1721]/98 shadow-[0_32px_100px_rgba(0,0,0,0.62)]"
            >
              <header className="flex shrink-0 items-start justify-between gap-6 border-b border-[#d0a06c]/28 px-5 py-4 sm:px-7 sm:py-5">
                <div>
                  <h2 id="audio-picker-title" className="font-serif text-2xl font-semibold text-[#ffe7c4] sm:text-3xl">
                    {activeInputMode === "examples" ? copy.examplesTitle : copy.modes.search.title}
                  </h2>
                  <p className="mt-1 max-w-3xl text-sm leading-relaxed text-[#c9ad91]">
                    {activeInputMode === "examples" ? copy.examplesDesc : copy.searchIntro}
                  </p>
                </div>
                <button
                  type="button"
                  autoFocus
                  onClick={() => setActiveInputMode(null)}
                  title={copy.closeAudioPicker}
                  aria-label={copy.closeAudioPicker}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#d0a06c]/38 bg-[#17121c] text-2xl leading-none text-[#d6b48e] transition hover:border-[#ffd083] hover:bg-[#302532] hover:text-[#ffe7c4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffd083]"
                >
                  ×
                </button>
              </header>

              {activeInputMode === "examples" && (
                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {audioCatalog.map((item) => (
                      <CatalogItemCard
                        key={item.id}
                        item={item}
                        disabled={analyzing}
                        onSelect={selectCatalogFromPicker}
                        copy={studyMode === true ? { ...copy, startWithThis: copy.studyMusicChoose } : copy}
                        expanded
                      />
                    ))}
                  </div>
                </div>
              )}

              {activeInputMode === "search" && (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="shrink-0 border-b border-[#d0a06c]/22 px-5 py-4 sm:px-7">
                    <div className="grid gap-x-8 gap-y-3 lg:grid-cols-2">
                      {MUSIC_SEARCH_TAG_GROUPS.map((group) => (
                        <div key={group.id} className="flex min-w-0 items-start gap-3">
                          <span className="w-16 shrink-0 pt-1.5 text-xs font-semibold text-[#b99b78]">{group.label}</span>
                          <div className="flex flex-wrap gap-2">
                            {MUSIC_SEARCH_TAGS.filter((tag) => tag.group === group.id).map((tag) => {
                              const selected = selectedSearchTags.includes(tag.id);
                              return (
                                <button
                                  key={tag.id}
                                  type="button"
                                  disabled={analyzing}
                                  aria-pressed={selected}
                                  onClick={() => toggleSearchTag(tag.id)}
                                  className={`rounded-full border px-3 py-1.5 text-xs transition ${
                                    selected
                                      ? "border-[#ffd083] bg-[#ffd083]/18 text-[#ffe5bd] shadow-[0_0_14px_rgba(255,208,131,0.12)]"
                                      : "border-[#d0a06c]/28 bg-[#18131f]/70 text-[#c9ad91] hover:border-[#ffd083]/70 hover:text-[#f1d0a9]"
                                  }`}
                                >
                                  {tag.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-7">
                    <div className="grid gap-4 xl:grid-cols-2">
                      {searchLoading && (
                        <div className="col-span-full border border-[#d0a06c]/28 bg-[#18131f]/70 px-4 py-8 text-center text-sm text-[#ccb092]">
                          {copy.searchLoading}
                        </div>
                      )}
                      {!searchLoading && !searchPerformed && (
                        <div className="col-span-full border border-[#d0a06c]/28 bg-[#18131f]/70 px-4 py-8 text-center text-sm text-[#ccb092]">
                          {copy.searchIdle}
                        </div>
                      )}
                      {!searchLoading && searchPerformed && externalResults.length === 0 && (
                        <div className="col-span-full border border-[#d0a06c]/28 bg-[#18131f]/70 px-4 py-8 text-center text-sm text-[#ccb092]">
                          {copy.searchEmpty}
                        </div>
                      )}
                      {!searchLoading && externalResults.map((item) => (
                        <ExternalMusicCard
                          key={`${item.provider}-${item.id}`}
                          item={item}
                          disabled={analyzing || Boolean(preparingSearchAudio)}
                          preparing={preparingSearchAudio?.id === item.id}
                          progress={preparingSearchAudio?.id === item.id ? preparingSearchAudio.progress : null}
                          onSelect={selectExternalFromPicker}
                          copy={studyMode === true ? { ...copy, startWithThis: copy.studyMusicChoose } : copy}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {analyzing && (
          <div className="fixed bottom-8 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full border border-[#f0bc72]/35 bg-[#1d1825]/86 px-5 py-3 text-sm text-[#ffe0b1] shadow-[0_14px_48px_rgba(0,0,0,0.35)] backdrop-blur">
            <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            <span>
              {!analysisServiceReady && analysisElapsedSeconds < 5
                ? copy.wakingAnalyzer
                : analysisElapsedSeconds < 4
                  ? copy.readingAudio
                  : analysisElapsedSeconds < 20
                    ? copy.extractingFeatures
                    : copy.finishingAnalysis}
            </span>
          </div>
        )}
      </div>
    </main>
  );
}

function ExternalMusicCard({
  item,
  disabled,
  preparing,
  progress,
  onSelect,
  copy,
}: {
  item: ExternalMusicResult;
  disabled: boolean;
  preparing: boolean;
  progress: number | null;
  onSelect: (item: ExternalMusicResult) => void;
  copy: typeof COPY.zh | typeof COPY.en;
}) {
  return (
    <div className="grid gap-3 rounded-[18px] border border-[#d0a06c]/36 bg-[#18131f]/72 p-4 md:grid-cols-[1fr_190px] md:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="truncate text-base font-semibold text-[#ffe7c4]">{item.title}</h3>
          <span className="rounded-full border border-[#d0a06c]/35 px-2 py-0.5 text-[11px] text-[#d7b58f]">
            {formatDuration(item.durationSeconds)}
          </span>
        </div>
        <p className="mt-1 text-sm text-[#c9ad91]">
          {copy.artist}: {item.artist}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {item.tags.slice(0, 6).map((tag) => (
            <span key={tag} className="rounded-full bg-[#f0bc72]/12 px-2 py-0.5 text-[11px] text-[#f3c98e]">
              {tag}
            </span>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-[#9f866c]">
          {copy.source}: Jamendo · {copy.license}:{" "}
          {item.licenseUrl ? (
            <a href={item.licenseUrl} target="_blank" rel="noreferrer" className="underline decoration-[#9f866c]/50 underline-offset-2">
              {item.license}
            </a>
          ) : (
            item.license
          )}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <audio controls preload="metadata" src={getExternalMusicPlaybackUrl(item.id, item.previewUrl)} className="h-9 w-full" aria-label={`${copy.preview} ${item.title}`} />
        <button
          type="button"
          disabled={disabled || !item.downloadable}
          onClick={() => onSelect(item)}
          className={`h-11 rounded-full border text-sm font-semibold transition ${
            disabled || !item.downloadable
              ? "cursor-not-allowed border-[#d0a06c]/25 bg-[#2b2430]/65 text-[#b99b78]"
              : "cursor-pointer border-[#ffd083] bg-[#ffd083] text-[#2c2028] shadow-[0_0_24px_rgba(255,194,103,0.32)] hover:bg-[#ffe0a6]"
          }`}
        >
          {preparing
            ? `${copy.preparingMusic}${progress === null ? "" : ` ${progress}%`}`
            : copy.startWithThis}
        </button>
      </div>
    </div>
  );
}

function CatalogItemCard({
  item,
  disabled,
  onSelect,
  copy,
  expanded = false,
}: {
  item: AudioCatalogItem;
  disabled: boolean;
  onSelect: (item: AudioCatalogItem) => void;
  copy: typeof COPY.zh | typeof COPY.en;
  expanded?: boolean;
}) {
  const [primaryTag, ...secondaryTags] = item.tags;

  const playCardPreview = async (card: HTMLDivElement) => {
    const audio = card.querySelector("audio");
    if (!audio) return;
    if (!audio.paused) return;

    document.querySelectorAll("audio").forEach((element) => {
      if (element !== audio) element.pause();
    });
    try {
      await audio.play();
    } catch {
      audio.pause();
    }
  };

  const pauseCardPreview = (card: HTMLDivElement) => {
    const audio = card.querySelector("audio");
    if (!audio) return;
    audio.pause();
  };

  return (
    <div
      className={`flex min-h-0 flex-col rounded-[14px] border border-[#d0a06c]/36 bg-[#18131f]/72 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition hover:-translate-y-0.5 hover:border-[#ffd083]/62 hover:bg-[#211925]/86 hover:shadow-[0_16px_36px_rgba(0,0,0,0.24)] ${
        expanded ? "h-[190px] p-4" : "h-[136px] p-2"
      }`}
      onMouseEnter={(event) => void playCardPreview(event.currentTarget)}
      onMouseMove={(event) => void playCardPreview(event.currentTarget)}
      onMouseLeave={(event) => pauseCardPreview(event.currentTarget)}
      onPointerEnter={(event) => void playCardPreview(event.currentTarget)}
      onFocus={(event) => void playCardPreview(event.currentTarget)}
      onBlur={(event) => pauseCardPreview(event.currentTarget)}
    >
      <div className="min-w-0 flex-1">
        <div className={`${expanded ? "mb-2" : "mb-1"} flex items-center justify-between gap-2`}>
          <span className={`rounded-full border border-[#ffd083]/55 bg-[#ffd083]/16 font-semibold text-[#ffe1a5] ${expanded ? "px-2.5 py-1 text-[11px]" : "px-2 py-0.5 text-[10px]"}`}>
            {primaryTag}
          </span>
          <span className={`whitespace-nowrap text-[#d7b58f] ${expanded ? "text-xs" : "text-[10px]"}`}>
            {formatDuration(item.durationSeconds)}
          </span>
        </div>
        <h3 className={`truncate font-semibold text-[#ffe7c4] ${expanded ? "text-base" : "text-xs"}`} title={item.name}>{item.name}</h3>
        <p className={`mt-0.5 truncate text-[#c9ad91] ${expanded ? "text-xs" : "text-[10px]"}`} title={item.artist}>{item.artist}</p>
        <div className={`${expanded ? "mt-2" : "mt-1"} flex flex-nowrap gap-1 overflow-hidden`}>
          {secondaryTags.slice(0, 3).map((tag) => (
            <span key={tag} className={`shrink-0 rounded-full bg-[#f0bc72]/12 px-1.5 py-0.5 text-[#f3c98e] ${expanded ? "text-[10px]" : "text-[9px]"}`}>
              {tag}
            </span>
          ))}
        </div>
      </div>
      <div className={`${expanded ? "mt-2 gap-2" : "mt-1 gap-1"} flex flex-col`}>
        <MiniAudioPreview item={item} copy={copy} />
        <button
          type="button"
          disabled={disabled}
          onClick={() => onSelect(item)}
          className={`${expanded ? "h-9 text-xs" : "h-6 text-[10px]"} rounded-full border font-semibold transition ${
            disabled
              ? "cursor-not-allowed border-[#d0a06c]/25 bg-[#2b2430]/65 text-[#b99b78]"
              : "cursor-pointer border-[#ffd083] bg-[#ffd083] text-[#2c2028] shadow-[0_0_24px_rgba(255,194,103,0.32)] hover:bg-[#ffe0a6]"
          }`}
        >
          {copy.startWithThis}
        </button>
      </div>
    </div>
  );
}

function MiniAudioPreview({
  item,
  copy,
}: {
  item: AudioCatalogItem;
  copy: typeof COPY.zh | typeof COPY.en;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(item.durationSeconds);
  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const handleSeek = (value: string) => {
    const audio = audioRef.current;
    if (!audio) return;
    const nextTime = (Number(value) / 100) * duration;
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  return (
    <div className="rounded-full border border-[#d0a06c]/28 bg-[#100d15]/62 px-2 py-0.5">
      <audio
        ref={audioRef}
        preload="metadata"
        src={item.file}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || item.durationSeconds)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
      />
      <div className="flex items-center gap-2">
        <input
          type="range"
          min="0"
          max="100"
          value={progress}
          onChange={(event) => handleSeek(event.target.value)}
          aria-label={`${copy.preview} ${item.name}`}
          className="h-1.5 min-w-0 flex-1 accent-[#ffd083]"
        />
        <span className="w-9 shrink-0 text-right text-[10px] text-[#d7b58f]">
          {formatDuration(currentTime)}
        </span>
      </div>
    </div>
  );
}
