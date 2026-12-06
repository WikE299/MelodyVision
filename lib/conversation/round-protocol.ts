import type {
  VisualBrief,
  VisualBriefFieldKey,
} from "../contracts/visual-brief.ts";
import {
  assessVisualBriefSlots,
  type VisualBriefSlotKey,
  type VisualBriefSlotStatus,
} from "../visual-brief/state.ts";

export type ConversationRoundGoal =
  | "subject-scene"
  | "space-composition"
  | "light-color-material"
  | "meaning-constraints";

export interface RoundGuidance {
  question: string;
  starters: string[];
}

export const ROUND_GUIDANCE: Record<ConversationRoundGoal, RoundGuidance> = {
  "subject-scene": {
    question: "这段音乐让你最先看见了什么？",
    starters: [],
  },
  "space-composition": {
    question: "这个画面把你放在怎样的空间里？",
    starters: [],
  },
  "light-color-material": {
    question: "这个画面最接近什么颜色、光线或质感？",
    starters: [],
  },
  "meaning-constraints": {
    question: "这幅画最想保留的感受是什么？",
    starters: [],
  },
};

const ROUND_GOALS = Object.keys(ROUND_GUIDANCE) as ConversationRoundGoal[];

const GOAL_FIELDS: Record<ConversationRoundGoal, VisualBriefFieldKey[]> = {
  "subject-scene": ["subject"],
  "space-composition": ["space", "composition"],
  "light-color-material": ["lighting", "palette", "materials", "atmosphere"],
  "meaning-constraints": ["personalMeaning", "mustInclude", "mustAvoid"],
};

const GOAL_SLOTS: Record<ConversationRoundGoal, VisualBriefSlotKey> = {
  "subject-scene": "scene",
  "space-composition": "spatial",
  "light-color-material": "sensory",
  "meaning-constraints": "meaning",
};

const SLOT_GAP_SCORE: Record<VisualBriefSlotStatus, number> = {
  conflicted: 1.15,
  missing: 1,
  partial: 0.6,
  filled: 0,
};

export function goalForCompletedRounds(completedUserRounds: number): ConversationRoundGoal {
  return ROUND_GOALS[Math.min(Math.max(completedUserRounds, 0), ROUND_GOALS.length - 1)];
}

function fieldGapScore(brief: VisualBrief, key: VisualBriefFieldKey) {
  const status = brief.fields[key].status;
  if (status === "missing") return 1;
  if (status === "conflicted") return 0.85;
  if (status === "suggested") return 0.45;
  return 0;
}

export function orderedGoalsForVisualBrief(
  brief: VisualBrief | null | undefined,
  completedUserRounds: number
): ConversationRoundGoal[] {
  if (!brief) {
    const first = goalForCompletedRounds(completedUserRounds);
    return [first, ...ROUND_GOALS.filter((goal) => goal !== first)];
  }

  const rotation = Math.min(Math.max(completedUserRounds, 0), ROUND_GOALS.length - 1);
  const slotStatus = new Map(
    assessVisualBriefSlots(brief.fields).map((slot) => [slot.key, slot.status])
  );
  return [...ROUND_GOALS]
    .sort((left, right) => {
      const leftSlotScore = SLOT_GAP_SCORE[slotStatus.get(GOAL_SLOTS[left]) || "missing"];
      const rightSlotScore = SLOT_GAP_SCORE[slotStatus.get(GOAL_SLOTS[right]) || "missing"];
      if (rightSlotScore !== leftSlotScore) return rightSlotScore - leftSlotScore;
      const leftFields = GOAL_FIELDS[left];
      const rightFields = GOAL_FIELDS[right];
      const leftScore = leftFields.reduce((total, key) => total + fieldGapScore(brief, key), 0) / leftFields.length;
      const rightScore = rightFields.reduce((total, key) => total + fieldGapScore(brief, key), 0) / rightFields.length;
      if (rightScore !== leftScore) return rightScore - leftScore;
      return (
        (ROUND_GOALS.indexOf(left) - rotation + ROUND_GOALS.length) % ROUND_GOALS.length
      ) - (
        (ROUND_GOALS.indexOf(right) - rotation + ROUND_GOALS.length) % ROUND_GOALS.length
      );
    });
}

export function goalForVisualBrief(
  brief: VisualBrief | null | undefined,
  completedUserRounds: number
): ConversationRoundGoal {
  return orderedGoalsForVisualBrief(brief, completedUserRounds)[0];
}
