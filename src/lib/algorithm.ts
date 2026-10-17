/** Local, rule-based sentence parsing. This module does not call an AI service. */
export type BlockType = "sequence" | "condition" | "repeat";

export interface AlgorithmBlock {
  id: string;
  type: BlockType;
  text: string;
  children: AlgorithmBlock[];
  repeatCount: number;
  conditionMet: boolean;
}

export interface Challenge {
  id: string;
  title: string;
  tag: string;
  prompt: string;
  blocks: AlgorithmBlock[];
}

export interface ExecutionStep {
  id: string;
  text: string;
  type: BlockType;
  iteration?: number;
  depth: number;
}

export interface AlgorithmAnalysis {
  sequences: number;
  conditions: number;
  repeats: number;
  totalSteps: number;
  feedback: {
    kind: "success" | "tip";
    title: string;
    message: string;
  }[];
}

const EXECUTION_LIMIT = 500;
const DEPTH_LIMIT = 8;
const REPEAT_LIMIT = 20;
const INPUT_LIMIT = 3000;
const BLOCK_LIMIT = 100;
const LABEL_LIMIT = 300;
let nextId = 0;

function createId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `block-${Date.now().toString(36)}-${nextId++}`
  );
}

function block(
  type: BlockType,
  text: string,
  children: AlgorithmBlock[] = [],
  repeatCount = 3,
): AlgorithmBlock {
  return {
    id: createId(),
    type,
    text,
    children,
    repeatCount,
    conditionMet: true,
  };
}

function repeatCount(value: number): number {
  return Number.isFinite(value)
    ? Math.min(REPEAT_LIMIT, Math.max(1, Math.floor(value)))
    : 1;
}

function cleanText(value: string): string {
  return value
    .replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)/, "")
    .replace(/\s+/g, " ")
    .replace(/^[,，:：\s]+|[,，:：\s]+$/g, "")
    .trim();
}

function actionText(value: string): string {
  return cleanText(value)
    .replace(/일어나서$/, "일어나기")
    .replace(/하고$/, "하기")
    .replace(/고$/, "기");
}

/** Keep long actions editable without dropping their text at the input's limit. */
function sequenceBlocks(value: string): AlgorithmBlock[] {
  const result: AlgorithmBlock[] = [];
  let remaining = actionText(value);
  while (remaining.length > LABEL_LIMIT) {
    const whitespace = remaining.lastIndexOf(" ", LABEL_LIMIT);
    const cut = whitespace > LABEL_LIMIT / 2 ? whitespace : LABEL_LIMIT;
    result.push(block("sequence", remaining.slice(0, cut).trim()));
    remaining = remaining.slice(cut).trim();
  }
  if (remaining) result.push(block("sequence", remaining));
  return result;
}

function splitActions(value: string): string[] {
  const marked = value.replace(
    /((?:하고|먹고|씻고|닫고|받고|열고|입고|신고|챙기고|일어나서|일어나고|확인하고|기다리고|정리하고|살펴보고|지우고|닦고))\s+/g,
    "$1\n",
  );
  return marked
    .split(
      /\n|\s*[,，]\s*|\s*(?:→|⇒|->)\s*|\s+(?:그리고|그다음|그\s+다음|그런\s+다음|이어서|다음으로|and\s+then|then)\s+|\s+and\s+(?=(?:check|wash|put|take|go|eat|open|close|start|stop|print|add|move|turn|wait|repeat)\b)/i,
    )
    .map(cleanText)
    .filter(Boolean);
}

function parsePart(source: string, depth = 0): AlgorithmBlock[] {
  const text = cleanText(source);
  if (!text) return [];
  // Root blocks are level one. Reserve the eighth and last level for actions.
  if (depth >= DEPTH_LIMIT - 1) return sequenceBlocks(text);

  // A leading repeat operator owns the following clause, including a condition.
  const leadingRepeat = text.match(
    /^(?:(\d+)\s*(?:번|회|차례)\s*반복(?:하기|한다|해요)?|반복|repeat\s+(\d+)\s+times?)\s*[:：]\s*(.*)$/i,
  );
  if (leadingRepeat) {
    const count = repeatCount(
      Number(leadingRepeat[1] ?? leadingRepeat[2] ?? 3),
    );
    return [
      block(
        "repeat",
        `${count}번 반복하기`,
        parsePart(leadingRepeat[3], depth + 1),
        count,
      ),
    ];
  }

  const englishCondition = text.match(
    /^(if|when|unless)\s+(.+?)(?:\s*[,，:：]\s*|\s+then\s+)(.+)$/i,
  );
  if (englishCondition) {
    if (
      englishCondition[1].length + englishCondition[2].length + 1 >
      LABEL_LIMIT
    )
      return sequenceBlocks(text);
    return [
      block(
        "condition",
        `${englishCondition[1]} ${englishCondition[2]}`,
        parsePart(englishCondition[3], depth + 1),
      ),
    ];
  }

  const koreanCondition = text.match(
    /^(?:만약\s*)?(.+?(?:않으면|으면|라면|다면|이면|면|경우(?:에는|에)?|때(?:에는|는)?))(?:\s*[,，:：]\s*|\s+)(.+)$/,
  );
  // Common nouns ending in 면 are not conditional verbs.
  if (
    koreanCondition &&
    !/(?:^|\s)(?:화면|라면|정면|측면|뒷면|앞면)$/.test(koreanCondition[1])
  ) {
    if (koreanCondition[1].length > LABEL_LIMIT) return sequenceBlocks(text);
    return [
      block(
        "condition",
        koreanCondition[1],
        parsePart(koreanCondition[2], depth + 1),
      ),
    ];
  }

  const labeledCondition = text.match(/^(?:조건|condition)\s*[:：]\s*(.+)$/i);
  if (labeledCondition)
    return labeledCondition[1].length > LABEL_LIMIT
      ? sequenceBlocks(text)
      : [block("condition", labeledCondition[1])];
  if (
    /^(?:만약\s*)?.+(?:으면|라면|다면|이면|면|경우(?:에는|에)?|때(?:에는|는)?)$/.test(
      text,
    ) &&
    !/(?:^|\s)(?:화면|라면|정면|측면|뒷면|앞면)$/.test(text)
  ) {
    return text.length > LABEL_LIMIT
      ? sequenceBlocks(text)
      : [block("condition", text.replace(/^만약\s*/, ""))];
  }
  if (/^(?:if|when|unless)\s+/i.test(text))
    return text.length > LABEL_LIMIT
      ? sequenceBlocks(text)
      : [block("condition", text)];

  const parts = splitActions(text);
  if (parts.length > 1) return parts.flatMap((part) => parsePart(part, depth));

  const numericRepeat = text.match(
    /(\d+)\s*(?:번|회|차례)(?:씩)?|\b(\d+)\s+times?\b/i,
  );
  if (numericRepeat) {
    const count = repeatCount(Number(numericRepeat[1] ?? numericRepeat[2]));
    const action = cleanText(
      text
        .replace(numericRepeat[0], "")
        .replace(/^repeat\s*/i, "")
        .replace(/\s*반복(?:하기|한다|해요|하세요)?\s*$/, "")
        .replace(/(?:하기|기)를\s*$/, "기"),
    );
    return [
      block(
        "repeat",
        `${count}번 반복하기`,
        action ? parsePart(action, depth + 1) : [],
        count,
      ),
    ];
  }

  return sequenceBlocks(text);
}

/**
 * Split explicit sentences and familiar connectors, then recognize condition and
 * numeric repeat phrases. Ambiguous wording stays editable; this is not a
 * correctness judgment or a general natural-language understanding model.
 * Input is limited to 3,000 characters and output to 100 blocks / eight levels;
 * long labels become multiple actions of at most 300 characters each.
 */
export function parseSentence(text: string): AlgorithmBlock[] {
  const parsed = text
    .slice(0, INPUT_LIMIT)
    .replace(/\r\n?/g, "\n")
    .replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)/gm, "")
    .split(/\n|[.!?。！？;；]+/)
    .flatMap((part) => parsePart(part));
  let remaining = BLOCK_LIMIT;
  function limit(items: AlgorithmBlock[]): AlgorithmBlock[] {
    const result: AlgorithmBlock[] = [];
    for (const item of items) {
      if (remaining === 0) break;
      remaining--;
      result.push({ ...item, children: limit(item.children) });
    }
    return result;
  }
  return limit(parsed);
}

/** Clone a template or saved algorithm without sharing mutable child arrays. */
export function instantiateBlocks(blocks: AlgorithmBlock[]): AlgorithmBlock[] {
  return blocks.map((item) => ({
    ...item,
    id: createId(),
    children: instantiateBlocks(item.children),
  }));
}

/**
 * Include structural headers so playback can highlight them. A false condition
 * executes its header but skips its children. Repeated child actions carry a
 * one-based iteration; nested loops use their own iteration. The preview is
 * bounded to 500 entries, eight nested levels, and 20 iterations per repeat.
 */
export function flattenExecution(blocks: AlgorithmBlock[]): ExecutionStep[] {
  const result: ExecutionStep[] = [];
  function visit(
    items: AlgorithmBlock[],
    depth: number,
    iteration?: number,
  ): void {
    if (depth >= DEPTH_LIMIT) return;
    for (const item of items) {
      if (result.length >= EXECUTION_LIMIT) return;
      result.push({
        id: item.id,
        text: item.text,
        type: item.type,
        depth,
        ...(iteration === undefined ? {} : { iteration }),
      });
      if (item.type === "condition" && item.conditionMet) {
        visit(item.children, depth + 1, iteration);
      } else if (item.type === "repeat") {
        for (let index = 1; index <= repeatCount(item.repeatCount); index++) {
          if (result.length >= EXECUTION_LIMIT) return;
          visit(item.children, depth + 1, index);
        }
      }
    }
  }
  visit(blocks, 0);
  return result;
}

/** Structural learning feedback and a small, explicitly heuristic order check. */
export function analyzeAlgorithm(blocks: AlgorithmBlock[]): AlgorithmAnalysis {
  const analysis: AlgorithmAnalysis = {
    sequences: 0,
    conditions: 0,
    repeats: 0,
    totalSteps: 0,
    feedback: [],
  };
  let emptyStructures = 0;
  let cappedRepeats = false;
  let maxDepth = 0;
  function count(items: AlgorithmBlock[], depth = 0): void {
    if (depth >= DEPTH_LIMIT) return;
    for (const item of items) {
      maxDepth = Math.max(maxDepth, depth + 1);
      if (item.type === "sequence") analysis.sequences++;
      if (item.type === "condition") analysis.conditions++;
      if (item.type === "repeat") {
        analysis.repeats++;
        if (item.repeatCount > REPEAT_LIMIT) cappedRepeats = true;
      }
      if (item.type !== "sequence" && item.children.length === 0)
        emptyStructures++;
      count(item.children, depth + 1);
    }
  }
  count(blocks);
  const execution = flattenExecution(blocks);
  const actions = execution.filter((item) => item.type === "sequence");
  analysis.totalSteps = actions.length;

  if (blocks.length === 0) {
    analysis.feedback.push({
      kind: "tip",
      title: "첫 단계를 만들어 볼까요?",
      message: "할 일을 문장으로 적거나 예제를 골라 순서 블록을 만들어 보세요.",
    });
    return analysis;
  }
  if (analysis.sequences > 0) {
    analysis.feedback.push({
      kind: "success",
      title: "실행할 행동이 있어요",
      message: `현재 조건과 반복 횟수로 실행하면 행동을 ${analysis.totalSteps}번 수행해요. 목적에 맞는 순서인지 실행하며 살펴보세요.`,
    });
  } else {
    analysis.feedback.push({
      kind: "tip",
      title: "실행할 행동을 넣어 보세요",
      message: "조건과 반복 안에 실제로 할 일을 나타내는 순서 블록이 필요해요.",
    });
  }
  if (analysis.conditions > 0) {
    analysis.feedback.push({
      kind: "success",
      title: "조건에 따라 실행이 달라져요",
      message:
        "조건이 참일 때만 안쪽 행동을 실행해요. 조건을 참과 거짓으로 바꾸어 결과를 비교해 보세요.",
    });
  }
  if (analysis.repeats > 0) {
    analysis.feedback.push({
      kind: "success",
      title: "같은 행동을 반복할 수 있어요",
      message:
        "반복 안에 있는 행동은 정한 횟수만큼 실행돼요. 횟수를 바꾸면 실제 행동 수가 어떻게 달라질까요?",
    });
  }
  if (emptyStructures > 0) {
    analysis.feedback.push({
      kind: "tip",
      title: "안쪽에 할 일을 넣어 보세요",
      message: `조건·반복 블록 ${emptyStructures}개의 안이 비어 있어요. 이 구조가 맡을 행동을 안쪽에 추가해 보세요.`,
    });
  }

  const shoesIndex = actions.findIndex((item) =>
    /신발.*(?:신|착용)/.test(item.text),
  );
  const washIndex = actions.findIndex((item) => /세수/.test(item.text));
  const departIndex = actions.findIndex((item) =>
    /(?:학교|집).*?(?:간다|가기|출발)|등교/.test(item.text),
  );
  const prepareIndex = actions.findIndex((item) =>
    /(?:가방|준비물|우산).*?(?:챙|확인)/.test(item.text),
  );
  if (shoesIndex >= 0 && washIndex > shoesIndex) {
    analysis.feedback.push({
      kind: "tip",
      title: "준비 순서를 살펴볼까요?",
      message:
        "등교 준비 예시에서는 보통 세수한 뒤 신발을 신어요. 이 안내는 예시를 바탕으로 한 힌트이므로, 내가 정한 목적과 상황에 맞게 판단해 보세요.",
    });
  }
  if (departIndex >= 0 && prepareIndex > departIndex) {
    analysis.feedback.push({
      kind: "tip",
      title: "출발 전에 준비를 마쳤나요?",
      message:
        "등교 준비 예시에서는 준비물을 챙긴 뒤 출발해요. 문장의 목적에 맞는 순서인지 확인해 보세요. 이 힌트가 모든 상황의 정답을 뜻하지는 않아요.",
    });
  }
  if (analysis.conditions === 0 && analysis.repeats === 0) {
    analysis.feedback.push({
      kind: "tip",
      title: "순차 구조를 만들었어요",
      message:
        "블록을 위에서 아래로 차례대로 실행해요. 목적에 필요할 때 조건이나 반복을 추가할 수 있어요.",
    });
  }
  if (execution.length >= EXECUTION_LIMIT || cappedRepeats) {
    analysis.feedback.push({
      kind: "tip",
      title: "미리보기 범위를 확인해 주세요",
      message:
        "빠른 학습을 위해 반복은 최대 20회, 실행 미리보기는 처음 500단계까지 보여 줘요. 반복 횟수나 안쪽 블록 수를 줄여 전체 흐름을 살펴보세요.",
    });
  }
  if (
    analysis.sequences + analysis.conditions + analysis.repeats >=
      BLOCK_LIMIT ||
    maxDepth >= DEPTH_LIMIT
  ) {
    analysis.feedback.push({
      kind: "tip",
      title: "긴 문장은 나누어 연습해 보세요",
      message:
        "문장 분해는 최대 3,000자, 100개 블록, 8단계 안에서 보여 줘요. 문장을 짧게 나누면 모든 행동과 구조를 더 쉽게 확인할 수 있어요.",
    });
  }
  return analysis;
}

function templateBlock(
  id: string,
  type: BlockType,
  text: string,
  children: AlgorithmBlock[] = [],
  count = 3,
): AlgorithmBlock {
  return { id, type, text, children, repeatCount: count, conditionMet: true };
}

export const CHALLENGES: Challenge[] = [
  {
    id: "morning",
    title: "비 오는 날 등교 준비",
    tag: "생활 속 알고리즘",
    prompt:
      "일어나서 세수한다. 비가 오면 우산을 챙긴다. 준비물을 3번 확인한다. 학교에 간다.",
    blocks: [
      templateBlock("morning-wake", "sequence", "일어난다"),
      templateBlock("morning-wash", "sequence", "세수한다"),
      templateBlock("morning-rain", "condition", "비가 오면", [
        templateBlock("morning-umbrella", "sequence", "우산을 챙긴다"),
      ]),
      templateBlock(
        "morning-repeat",
        "repeat",
        "3번 반복하기",
        [templateBlock("morning-supplies", "sequence", "준비물을 확인한다")],
        3,
      ),
      templateBlock("morning-school", "sequence", "학교에 간다"),
    ],
  },
  {
    id: "classroom",
    title: "깨끗한 교실 만들기",
    tag: "학교 속 알고리즘",
    prompt:
      "칠판을 지운다. 책상 닦기를 4번 반복한다. 쓰레기가 재활용품이면 분리수거함에 넣는다. 창문을 닫는다.",
    blocks: [
      templateBlock("classroom-board", "sequence", "칠판을 지운다"),
      templateBlock(
        "classroom-repeat",
        "repeat",
        "4번 반복하기",
        [templateBlock("classroom-desk", "sequence", "책상 닦기")],
        4,
      ),
      templateBlock("classroom-recycle", "condition", "쓰레기가 재활용품이면", [
        templateBlock("classroom-bin", "sequence", "분리수거함에 넣는다"),
      ]),
      templateBlock("classroom-window", "sequence", "창문을 닫는다"),
    ],
  },
  {
    id: "garden",
    title: "우리 반 화분 돌보기",
    tag: "탐구하는 알고리즘",
    prompt:
      "화분 앞에 선다. 흙이 마르면 물을 준다. 잎을 3번 살펴본다. 물뿌리개를 정리한다.",
    blocks: [
      templateBlock("garden-start", "sequence", "화분 앞에 선다"),
      templateBlock("garden-dry", "condition", "흙이 마르면", [
        templateBlock("garden-water", "sequence", "물을 준다"),
      ]),
      templateBlock(
        "garden-repeat",
        "repeat",
        "3번 반복하기",
        [templateBlock("garden-leaves", "sequence", "잎을 살펴본다")],
        3,
      ),
      templateBlock("garden-finish", "sequence", "물뿌리개를 정리한다"),
    ],
  },
];
