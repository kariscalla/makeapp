import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowDownUp,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  CheckCheck,
  ChevronRight,
  CircleHelp,
  Clock3,
  Code2,
  Download,
  Flag,
  GitBranch,
  GripVertical,
  History,
  LayoutGrid,
  Lightbulb,
  ListOrdered,
  Maximize2,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Route,
  Save,
  Shuffle,
  Sparkles,
  Sprout,
  Trash2,
  Upload,
  Workflow,
  X,
} from "lucide-react";
import {
  CHALLENGES,
  analyzeAlgorithm,
  flattenExecution,
  instantiateBlocks,
  parseSentence,
} from "./lib/algorithm";
import type { AlgorithmBlock, BlockType } from "./lib/algorithm";
import {
  insertBlock,
  moveBlock,
  removeBlock,
  updateBlock,
  validateBlocks,
} from "./lib/editor";

const DRAFT_KEY = "algolab.draft.v1";
const RECORD_KEY = "algolab.records.v1";
const makeId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `block-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const TYPE_LABEL: Record<BlockType, string> = {
  sequence: "순차",
  condition: "선택",
  repeat: "반복",
};
const TYPE_ICON = {
  sequence: ListOrdered,
  condition: GitBranch,
  repeat: RotateCw,
};
const CONCEPTS = {
  sequence: {
    title: "순차는 차례대로!",
    description:
      "위에서 아래로, 정해진 순서대로 행동해요. 양말을 신은 다음 신발을 신는 것처럼요.",
    example: ["양말 신기", "신발 신기", "현관문 열기"],
  },
  condition: {
    title: "선택은 조건에 따라!",
    description:
      "조건을 확인하고 행동을 결정해요. 비가 온다면 우산을 챙기고, 오지 않으면 지나가요.",
    example: ["비가 오나요?", "참 → 우산 챙기기", "거짓 → 다음 단계로"],
  },
  repeat: {
    title: "반복은 여러 번!",
    description:
      "같은 행동을 정해진 횟수만큼 되풀이해요. 블록을 여러 개 만들지 않아도 돼요.",
    example: [
      "3번 반복하기",
      "준비물 하나 확인하기",
      "모두 확인하면 다음 단계로",
    ],
  },
};
type RecordItem = {
  id: string;
  title: string;
  prompt: string;
  blocks: AlgorithmBlock[];
  createdAt: string;
};
function readDraft(): { prompt: string; blocks: AlgorithmBlock[] } | null {
  try {
    const value = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    return typeof value?.prompt === "string" &&
      value.prompt.length <= 3000 &&
      validateBlocks(value.blocks)
      ? value
      : null;
  } catch {
    return null;
  }
}
function readRecords(): RecordItem[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(RECORD_KEY) || "[]");
    return Array.isArray(value)
      ? value
          .filter(
            (r): r is RecordItem =>
              typeof r?.id === "string" &&
              typeof r?.title === "string" &&
              typeof r?.prompt === "string" &&
              typeof r?.createdAt === "string" &&
              validateBlocks(r.blocks),
          )
          .slice(0, 20)
      : [];
  } catch {
    return [];
  }
}
function freshBlock(type: BlockType): AlgorithmBlock {
  return {
    id: makeId(),
    type,
    text:
      type === "sequence"
        ? "새로운 행동을 적어 보세요"
        : type === "condition"
          ? "어떤 조건을 확인할까요?"
          : "같은 행동을 반복해요",
    children:
      type === "sequence"
        ? []
        : [
            {
              id: makeId(),
              type: "sequence",
              text:
                type === "condition" ? "조건이 참일 때 할 행동" : "반복할 행동",
              children: [],
              conditionMet: true,
              repeatCount: 3,
            },
          ],
    repeatCount: 3,
    conditionMet: true,
  };
}

export default function App() {
  const [initial] = useState(readDraft);
  const [prompt, setPrompt] = useState(initial?.prompt ?? CHALLENGES[0].prompt);
  const [blocks, setBlocks] = useState<AlgorithmBlock[]>(
    initial?.blocks ?? instantiateBlocks(CHALLENGES[0].blocks),
  );
  const [challengeId, setChallengeId] = useState(
    initial ? "" : CHALLENGES[0].id,
  );
  const [view, setView] = useState<"edit" | "flow">("edit");
  const [concept, setConcept] = useState<BlockType>("condition");
  const [modal, setModal] = useState<"guide" | "records" | null>(null);
  const [records, setRecords] = useState<RecordItem[]>(readRecords);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [checked, setChecked] = useState(false);
  const [runIndex, setRunIndex] = useState(-1);
  const [isRunning, setIsRunning] = useState(false);
  const [dragged, setDragged] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState("");
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [moveMenu, setMoveMenu] = useState<string | null>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const analysis = useMemo(() => analyzeAlgorithm(blocks), [blocks]);
  const execution = useMemo(() => flattenExecution(blocks), [blocks]);
  const activeStep = execution[runIndex];
  const currentChallenge = CHALLENGES.find((c) => c.id === challengeId);
  const totalBlocks =
    analysis.sequences + analysis.conditions + analysis.repeats;

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ prompt, blocks }));
      setStorageAvailable(true);
    } catch {
      setStorageAvailable(false);
    }
  }, [prompt, blocks]);
  useEffect(() => {
    setRunIndex(-1);
    setIsRunning(false);
    setChecked(false);
  }, [blocks]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3200);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (!isRunning) return;
    const timer = setTimeout(() => {
      if (runIndex + 1 < execution.length) setRunIndex(runIndex + 1);
      else {
        setIsRunning(false);
        setToast("실행 완료! 행동의 순서가 목적에 맞는지 살펴보세요.");
      }
    }, 1100);
    return () => clearTimeout(timer);
  }, [isRunning, runIndex, execution.length]);
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement as HTMLElement | null;
    modalRef.current?.querySelector<HTMLElement>("button")?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModal(null);
      if (event.key === "Tab" && modalRef.current) {
        const items = modalRef.current.querySelectorAll<HTMLElement>(
          'button, input, [tabindex="0"]',
        );
        const first = items[0],
          last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        }
        if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => {
      document.removeEventListener("keydown", handler);
      document.body.style.overflow = previousOverflow;
      previous?.focus();
    };
  }, [modal]);
  useEffect(() => {
    if (!moveMenu) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoveMenu(null);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [moveMenu]);

  function decompose() {
    if (!prompt.trim()) {
      setError("어떤 일을 할지 문장을 먼저 적어 주세요.");
      promptRef.current?.focus();
      return;
    }
    const result = parseSentence(prompt);
    if (!result.length) {
      setError(
        "행동을 담은 문장을 적어 주세요. 예: 일어나서 세수하고 밥을 먹어요.",
      );
      return;
    }
    if (!validateBlocks(result)) {
      setError("문장을 더 짧게 나누어 적어 주세요.");
      return;
    }
    setBlocks(result);
    setView("edit");
    setError("");
    setChallengeId("");
    setToast(
      `${result.length}개의 큰 단계로 나눴어요. 뜻과 순서를 직접 다듬어 보세요!`,
    );
  }
  function chooseChallenge(id: string) {
    const challenge = CHALLENGES.find((c) => c.id === id)!;
    setChallengeId(id);
    setPrompt(challenge.prompt);
    setBlocks(instantiateBlocks(challenge.blocks));
    setError("");
    setView("edit");
  }
  function add(type: BlockType, parentId: string | null = null) {
    if (totalBlocks + (type === "sequence" ? 1 : 2) > 100) {
      setToast("한 알고리즘에는 100개까지 블록을 추가할 수 있어요.");
      return;
    }
    setBlocks((previous) => insertBlock(previous, freshBlock(type), parentId));
  }
  function saveRecord() {
    if (!blocks.length) {
      setToast("블록을 먼저 만들어 주세요.");
      return;
    }
    const item: RecordItem = {
      id: makeId(),
      title:
        currentChallenge?.title ??
        (prompt.trim().slice(0, 25) || "나의 알고리즘"),
      prompt,
      blocks: structuredClone(blocks),
      createdAt: new Date().toISOString(),
    };
    const next = [item, ...records].slice(0, 20);
    try {
      localStorage.setItem(RECORD_KEY, JSON.stringify(next));
      setRecords(next);
      setToast("내 학습 기록에 저장했어요. 이 브라우저에서 다시 열 수 있어요.");
    } catch {
      setToast("저장 공간이 부족해요. 내려받기로 파일을 보관해 주세요.");
    }
  }
  function deleteRecord(id: string) {
    const next = records.filter((r) => r.id !== id);
    try {
      localStorage.setItem(RECORD_KEY, JSON.stringify(next));
      setRecords(next);
    } catch {
      setToast("기록을 지우지 못했어요. 브라우저 저장 설정을 확인해 주세요.");
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            { app: "algolab", version: 1, prompt, blocks },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `algolab-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setToast("알고리즘을 JSON 파일로 내려받았어요.");
  }
  async function importFile(file?: File) {
    if (!file) return;
    try {
      if (file.size > 1_000_000) throw new Error("size");
      const data = JSON.parse(await file.text());
      if (
        data?.app !== "algolab" ||
        data?.version !== 1 ||
        typeof data.prompt !== "string" ||
        data.prompt.length > 3000 ||
        !validateBlocks(data.blocks)
      )
        throw new Error("format");
      setPrompt(data.prompt);
      setBlocks(instantiateBlocks(data.blocks));
      setChallengeId("");
      setModal(null);
      setView("edit");
      setToast("파일에서 알고리즘을 불러왔어요.");
    } catch {
      setToast(
        "알고랩에서 내려받은 JSON 파일인지 확인해 주세요. 파일은 1MB까지 열 수 있어요.",
      );
    }
    if (fileRef.current) fileRef.current.value = "";
  }
  function shuffleBlocks() {
    if (blocks.length < 2) return;
    const next = [...blocks];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    if (next.every((item, i) => item.id === blocks[i].id))
      next.push(next.shift()!);
    setBlocks(next);
    setToast("큰 단계의 순서를 섞었어요. 목적에 맞게 다시 배치해 보세요!");
  }
  function moveDestinations(
    items: AlgorithmBlock[],
    excludedId: string,
  ): AlgorithmBlock[] {
    return items.flatMap((item) =>
      item.id === excludedId
        ? []
        : [
            ...(item.type !== "sequence" ? [item] : []),
            ...moveDestinations(item.children, excludedId),
          ],
    );
  }
  function moveTo(id: string, parent: AlgorithmBlock | null) {
    const next = moveBlock(
      blocks,
      id,
      parent?.id ?? null,
      parent?.children.length ?? blocks.length,
    );
    setBlocks(next);
    setMoveMenu(null);
    setToast(
      next === blocks
        ? "이미 같은 위치에 있거나 안쪽 단계가 너무 많아요."
        : "블록의 위치를 옮겼어요. 실행 흐름을 확인해 보세요.",
    );
  }
  function startRun() {
    if (!execution.length) {
      setToast("실행할 블록을 먼저 추가해 주세요.");
      return;
    }
    if (isRunning) {
      setIsRunning(false);
      return;
    }
    if (runIndex < 0 || runIndex >= execution.length - 1) setRunIndex(0);
    setIsRunning(true);
  }
  function dropZone(parentId: string | null, index: number) {
    const key = `${parentId ?? "root"}-${index}`;
    return (
      <div
        className={`drop-zone ${dropTarget === key && dragged ? "drop-active" : ""}`}
        onDragOver={(event) => {
          if (!dragged) return;
          event.preventDefault();
          event.stopPropagation();
          setDropTarget(key);
        }}
        onDragLeave={() => setDropTarget("")}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (dragged)
            setBlocks((previous) =>
              moveBlock(previous, dragged, parentId, index),
            );
          setDragged(null);
          setDropTarget("");
        }}
      />
    );
  }
  function renderBlocks(
    items: AlgorithmBlock[],
    parentId: string | null = null,
    depth = 0,
  ) {
    return (
      <div className={`block-list ${depth ? "nested-list" : ""}`}>
        {dropZone(parentId, 0)}
        {items.map((block, index) => {
          const Icon = TYPE_ICON[block.type];
          return (
            <div key={block.id} className="block-wrap">
              <div
                className={`algorithm-block ${block.type} ${activeStep?.id === block.id ? "executing" : ""} ${dragged === block.id ? "is-dragged" : ""}`}
                data-block-id={block.id}
              >
                <div className="block-main">
                  <span
                    className="drag-handle"
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/plain", block.id);
                      event.dataTransfer.effectAllowed = "move";
                      setDragged(block.id);
                    }}
                    onDragEnd={() => {
                      setDragged(null);
                      setDropTarget("");
                    }}
                    title="끌어서 순서 바꾸기"
                  >
                    <GripVertical size={16} />
                  </span>
                  {!depth && (
                    <span className="step-number">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                  )}
                  <div className="block-body">
                    <span className={`type-label ${block.type}`}>
                      <Icon size={12} />
                      {TYPE_LABEL[block.type]}
                    </span>
                    <input
                      className="block-text"
                      aria-label={`${TYPE_LABEL[block.type]} ${index + 1}번 블록 내용`}
                      value={block.text}
                      maxLength={300}
                      onChange={(event) =>
                        setBlocks((previous) =>
                          updateBlock(previous, block.id, {
                            text: event.target.value,
                          }),
                        )
                      }
                    />
                  </div>
                  <div className="block-actions">
                    <button
                      className="icon-button tiny"
                      aria-label={`${block.text} 위로 이동`}
                      disabled={index === 0}
                      onClick={() =>
                        setBlocks((previous) =>
                          moveBlock(previous, block.id, parentId, index - 1),
                        )
                      }
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      className="icon-button tiny"
                      aria-label={`${block.text} 아래로 이동`}
                      disabled={index === items.length - 1}
                      onClick={() =>
                        setBlocks((previous) =>
                          moveBlock(previous, block.id, parentId, index + 2),
                        )
                      }
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      className="icon-button tiny move-trigger"
                      aria-label={`${block.text} 이동 위치 선택`}
                      aria-expanded={moveMenu === block.id}
                      onClick={() =>
                        setMoveMenu((current) =>
                          current === block.id ? null : block.id,
                        )
                      }
                    >
                      <MoreHorizontal size={14} />
                    </button>
                    <button
                      className="icon-button tiny delete"
                      aria-label={`${block.text} 삭제`}
                      onClick={() =>
                        setBlocks((previous) => removeBlock(previous, block.id))
                      }
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
                {moveMenu === block.id && (
                  <div className="move-menu">
                    <div>
                      <strong>어디로 옮길까요?</strong>
                      <button
                        className="icon-button tiny"
                        aria-label="이동 메뉴 닫기"
                        onClick={() => setMoveMenu(null)}
                      >
                        <X size={12} />
                      </button>
                    </div>
                    <button onClick={() => moveTo(block.id, null)}>
                      <ListOrdered size={13} />
                      바깥 순서의 맨 아래로
                    </button>
                    {moveDestinations(blocks, block.id).map((target) => (
                      <button
                        key={target.id}
                        onClick={() => moveTo(block.id, target)}
                      >
                        <span className={`type-label ${target.type}`}>
                          {TYPE_LABEL[target.type]}
                        </span>
                        <span>{target.text} 안으로</span>
                      </button>
                    ))}
                  </div>
                )}
                {block.type === "condition" && (
                  <div className="block-setting">
                    <span>
                      <GitBranch size={12} />
                      조건이 참이면 아래 행동을 해요
                    </span>
                    <button
                      className={`condition-toggle ${block.conditionMet ? "on" : ""}`}
                      aria-label={`${block.text} 조건`}
                      aria-pressed={block.conditionMet}
                      onClick={() =>
                        setBlocks((previous) =>
                          updateBlock(previous, block.id, {
                            conditionMet: !block.conditionMet,
                          }),
                        )
                      }
                    >
                      <span />
                      {block.conditionMet ? "참" : "거짓"}
                    </button>
                  </div>
                )}
                {block.type === "repeat" && (
                  <div className="block-setting">
                    <span>
                      <RotateCw size={12} />
                      아래 행동을 반복해요
                    </span>
                    <label className="repeat-control">
                      <input
                        type="number"
                        min={1}
                        max={20}
                        step={1}
                        aria-label="반복 횟수"
                        value={block.repeatCount}
                        onChange={(event) => {
                          const count = Math.min(
                            20,
                            Math.max(
                              1,
                              Math.trunc(Number(event.target.value)) || 1,
                            ),
                          );
                          setBlocks((previous) =>
                            updateBlock(previous, block.id, {
                              repeatCount: count,
                              ...(/^\d+번 반복하기$/.test(block.text)
                                ? { text: `${count}번 반복하기` }
                                : {}),
                            }),
                          );
                        }}
                      />
                      <span>번</span>
                    </label>
                  </div>
                )}
                {(block.children.length > 0 || block.type !== "sequence") && (
                  <div className="nested-content">
                    {renderBlocks(block.children, block.id, depth + 1)}
                    {depth < 4 && (
                      <button
                        className="add-child"
                        onClick={() => add("sequence", block.id)}
                      >
                        <Plus size={12} />
                        안에 행동 추가
                      </button>
                    )}
                  </div>
                )}
              </div>
              {dropZone(parentId, index + 1)}
            </div>
          );
        })}
      </div>
    );
  }
  function renderFlow(items: AlgorithmBlock[], compact = false) {
    return (
      <div className={`flow-list ${compact ? "compact" : ""}`}>
        {items.map((block) => (
          <div className="flow-item" key={block.id}>
            <div className="flow-connector" />
            <div
              className={`flow-node ${block.type} ${activeStep?.id === block.id ? "executing" : ""}`}
            >
              <span>
                {block.type === "condition" ? (
                  <GitBranch size={13} />
                ) : block.type === "repeat" ? (
                  <RotateCw size={13} />
                ) : (
                  <ListOrdered size={13} />
                )}
              </span>
              <span>{block.text}</span>
              {block.type === "repeat" && <small>×{block.repeatCount}</small>}
            </div>
            {block.type === "condition" && (
              <span className="flow-branch-label">
                {block.conditionMet ? "참 → 실행" : "거짓 → 건너뛰기"}
              </span>
            )}
            {!!block.children.length && (
              <div
                className={`flow-children ${block.type === "condition" && !block.conditionMet ? "inactive" : ""}`}
              >
                {renderFlow(block.children, compact)}
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <a
            className="brand"
            href="#"
            aria-label="알고랩 학습 공간"
            onClick={(event) => {
              event.preventDefault();
              setModal(null);
            }}
          >
            <span className="brand-mark">
              <Workflow size={23} strokeWidth={2.3} />
            </span>
            <span>
              알고랩<span className="brand-en">algo lab</span>
            </span>
          </a>
          <nav className="main-nav" aria-label="메인 메뉴">
            <button
              className={!modal ? "active" : ""}
              onClick={() => setModal(null)}
            >
              <LayoutGrid size={16} />
              학습 공간
            </button>
            <button
              className={modal === "guide" ? "active" : ""}
              onClick={() => setModal("guide")}
            >
              <BookOpen size={16} />
              개념 가이드
            </button>
            <button
              className={modal === "records" ? "active" : ""}
              onClick={() => setModal("records")}
            >
              <History size={16} />내 학습 기록
              {records.length > 0 && (
                <span className="nav-count">{records.length}</span>
              )}
            </button>
          </nav>
          <div className="header-right">
            <span className="student-label">
              <span />
              학생 모드
            </span>
            <button
              className="icon-button help-button"
              aria-label="사용 방법"
              onClick={() => setModal("guide")}
            >
              <CircleHelp size={20} />
            </button>
            <span className="avatar">나</span>
          </div>
        </div>
      </header>
      <main>
        <section className="page-intro">
          <div>
            <div className="eyebrow">
              <span />
              생각을 연결하는 알고리즘 교실
            </div>
            <h1>
              작은 생각을 모아, <span>알고리즘으로.</span>
              <span className="title-spark">
                <Sparkles size={24} />
              </span>
            </h1>
            <p>
              문장을 나누고, 순서를 바꾸고, 실행해 보세요. 나만의 문제 해결
              방법이 완성돼요.
            </p>
          </div>
          <div className="intro-illustration" aria-hidden="true">
            <div className="illustration-dot d1" />
            <div className="mini-card mini-a">
              <ListOrdered size={19} />
              <span>차례대로</span>
            </div>
            <div className="mini-card mini-b">
              <GitBranch size={19} />
              <span>조건에 따라</span>
            </div>
            <div className="mini-card mini-c">
              <RotateCw size={19} />
              <span>다시 한 번</span>
            </div>
            <svg
              className="illustration-lines"
              width="260"
              height="100"
              viewBox="0 0 260 100"
            >
              <path
                d="M45 50h60m40 0h70"
                fill="none"
                stroke="#cfcee7"
                strokeWidth="2"
                strokeDasharray="4 4"
              />
            </svg>
            <Sparkles className="ill-spark" size={20} />
          </div>
        </section>
        <section className="journey" aria-label="학습 순서">
          <div className="journey-step">
            <span className="journey-number">1</span>
            <span>생각을 문장으로</span>
            <ChevronRight size={15} />
          </div>
          <div className="journey-step current">
            <span className="journey-number">2</span>
            <span>알고리즘 만들기</span>
            <ChevronRight size={15} />
          </div>
          <div className="journey-step">
            <span className="journey-number">3</span>
            <span>실행하며 발견하기</span>
          </div>
          <div className="journey-note">
            <Sprout size={16} />
            정답보다 생각하는 과정이 중요해요
          </div>
        </section>
        <div className="studio-layout">
          <aside className="left-column">
            <section className="panel input-panel">
              <div className="section-heading">
                <span className="heading-icon purple">
                  <Code2 size={18} />
                </span>
                <h2>어떤 일을 해볼까요?</h2>
              </div>
              <p className="panel-description">
                해결하고 싶은 일을 일상 속 문장으로
                <br className="desktop-break" /> 자유롭게 적어 주세요.
              </p>
              <label className="input-label" htmlFor="sentence">
                나의 문장<span>최대 3,000자</span>
              </label>
              <div className={`prompt-box ${error ? "has-error" : ""}`}>
                <textarea
                  id="sentence"
                  ref={promptRef}
                  maxLength={3000}
                  value={prompt}
                  onChange={(event) => {
                    setPrompt(event.target.value);
                    setError("");
                    setChallengeId("");
                  }}
                  placeholder="예: 아침에 일어나서 세수를 해요. 비가 오면 우산을 챙겨요."
                />
                <span className="char-count">
                  {prompt.length.toLocaleString()} / 3,000
                </span>
              </div>
              {error && (
                <p className="input-error" role="alert">
                  {error}
                </p>
              )}
              <button
                className="primary-button decompose-button"
                onClick={decompose}
              >
                <Sparkles size={16} />
                작은 단계로 나누기
                <ArrowRight size={16} />
              </button>
              <p className="parser-note">
                문장의 표현을 바탕으로 나눠요.
                <br />
                나눈 단계는 직접 고칠 수 있어요.
              </p>
              <div className="example-heading">
                <span>이런 문장으로 시작해요</span>
                <span className="example-line" />
              </div>
              <div className="challenge-list">
                {CHALLENGES.map((challenge, i) => (
                  <button
                    key={challenge.id}
                    className={`challenge-button ${challengeId === challenge.id ? "selected" : ""}`}
                    onClick={() => chooseChallenge(challenge.id)}
                  >
                    <span className={`challenge-icon icon-${i}`}>
                      {i === 0 ? (
                        <Flag size={17} />
                      ) : i === 1 ? (
                        <ListOrdered size={17} />
                      ) : (
                        <Sprout size={17} />
                      )}
                    </span>
                    <span>
                      <strong>{challenge.title}</strong>
                      <small>{challenge.tag}</small>
                    </span>
                    <ChevronRight size={15} />
                  </button>
                ))}
              </div>
            </section>
            <section className="thinking-card">
              <div className="thinking-title">
                <span>
                  <Lightbulb size={17} />
                </span>
                잠깐, 생각해 볼까요?
              </div>
              <p>
                “양말을 신기 전에
                <br />
                <strong>신발부터 신는다면?”</strong>
              </p>
              <div className="thinking-art" aria-hidden="true">
                <span className="art-block">
                  <ListOrdered size={16} />
                  <i />
                </span>
                <ArrowDownUp size={21} />
                <span className="art-block art-purple">
                  <ListOrdered size={16} />
                  <i />
                </span>
              </div>
              <span className="thinking-caption">
                같은 행동도 순서가 달라지면
                <br />
                결과가 달라질 수 있어요.
              </span>
            </section>
          </aside>
          <section className="panel workspace-panel">
            <div className="workspace-header">
              <div>
                <div className="workspace-title">
                  <span className="heading-icon mint">
                    <Workflow size={18} />
                  </span>
                  <h2>나의 알고리즘</h2>
                  <span className="block-count">{totalBlocks}개 블록</span>
                </div>
                <p>블록을 끌어다 놓거나 화살표로 순서를 바꿔 보세요.</p>
              </div>
              <button
                className="icon-button"
                title="현재 알고리즘 내려받기"
                aria-label="현재 알고리즘 내려받기"
                onClick={download}
              >
                <Download size={18} />
              </button>
            </div>
            <div className="workspace-toolbar">
              <div
                className="view-switch"
                role="group"
                aria-label="작업 공간 보기"
              >
                <button
                  className={view === "edit" ? "active" : ""}
                  onClick={() => setView("edit")}
                >
                  <LayoutGrid size={14} />
                  블록 편집
                </button>
                <button
                  className={view === "flow" ? "active" : ""}
                  onClick={() => setView("flow")}
                >
                  <Route size={14} />
                  흐름 보기
                </button>
              </div>
              <div className="toolbar-right">
                <button
                  className="shuffle-button"
                  disabled={blocks.length < 2}
                  onClick={shuffleBlocks}
                  title="큰 단계의 순서를 섞어 다시 도전하기"
                >
                  <Shuffle size={13} />
                  <span>순서 섞기</span>
                </button>
                <span className="saved-indicator">
                  <span className={storageAvailable ? "" : "warning"} />
                  {storageAvailable ? "자동 저장됨" : "브라우저 저장 불가"}
                </span>
              </div>
            </div>
            <div className={`canvas ${view === "flow" ? "flow-canvas" : ""}`}>
              <div className="canvas-start">
                <span className="start-dot" />
                시작
              </div>
              {!blocks.length ? (
                <div className="empty-canvas">
                  <Workflow size={36} />
                  <h3>생각을 블록으로 연결해요</h3>
                  <p>왼쪽에 문장을 적거나 아래에서 블록을 추가하세요.</p>
                </div>
              ) : view === "edit" ? (
                renderBlocks(blocks)
              ) : (
                <div className="large-flow">{renderFlow(blocks)}</div>
              )}
              {view === "edit" && (
                <button
                  className="add-block-wide"
                  onClick={() => add("sequence")}
                >
                  <Plus size={16} />
                  다음 행동 추가하기
                </button>
              )}
              <div className="canvas-end">
                <span className="end-dot" />끝
              </div>
            </div>
            <div className="add-toolbar">
              <span>블록 추가</span>
              {(["sequence", "condition", "repeat"] as BlockType[]).map(
                (type) => {
                  const Icon = TYPE_ICON[type];
                  return (
                    <button
                      key={type}
                      className={`add-type ${type}`}
                      onClick={() => add(type)}
                    >
                      <Icon size={14} />
                      {TYPE_LABEL[type]}
                      <Plus size={13} />
                    </button>
                  );
                },
              )}
              <button
                className="icon-button reset-button"
                aria-label="현재 문장으로 블록 다시 만들기"
                title="현재 문장으로 다시 만들기"
                onClick={decompose}
              >
                <RotateCcw size={15} />
              </button>
            </div>
            <div className="execution-bar">
              <div className="execution-label">
                <span
                  className={`execution-status ${isRunning ? "playing" : ""}`}
                />
                <span>
                  {isRunning
                    ? "실행 중이에요"
                    : runIndex >= execution.length - 1 && execution.length
                      ? "실행을 마쳤어요"
                      : runIndex >= 0
                        ? "잠시 멈췄어요"
                        : "준비가 되면 실행해 보세요"}
                </span>
              </div>
              <div className="execution-buttons">
                <button
                  className="icon-button"
                  aria-label="실행 처음으로"
                  onClick={() => {
                    setIsRunning(false);
                    setRunIndex(-1);
                  }}
                >
                  <RotateCcw size={15} />
                </button>
                <button
                  className="secondary-button step-button"
                  disabled={
                    !execution.length || runIndex === execution.length - 1
                  }
                  onClick={() => {
                    setIsRunning(false);
                    setRunIndex((current) =>
                      Math.min(execution.length - 1, current + 1),
                    );
                  }}
                >
                  한 단계씩
                  <ChevronRight size={14} />
                </button>
                <button className="run-button" onClick={startRun}>
                  {isRunning ? (
                    <Pause size={14} fill="currentColor" />
                  ) : (
                    <Play size={14} fill="currentColor" />
                  )}
                  {isRunning ? "일시 정지" : "실행하기"}
                </button>
              </div>
            </div>
            {execution.length >= 500 && (
              <p className="execution-limit">
                실행은 처음 500단계까지 보여 줘요. 전체 흐름을 보려면 반복
                횟수를 줄여 주세요.
              </p>
            )}
            {activeStep && (
              <div className="execution-detail" aria-live="polite">
                <span>
                  {runIndex + 1} / {execution.length}
                </span>
                <strong>{activeStep.text}</strong>
                {activeStep.iteration != null && (
                  <small>{activeStep.iteration}번째 반복</small>
                )}
              </div>
            )}
          </section>
          <aside className="right-column">
            <section className="panel overview-panel">
              <div className="section-heading">
                <span className="heading-icon blue">
                  <Route size={18} />
                </span>
                <h2>한눈에 보는 흐름</h2>
              </div>
              <div className="overview-topline">
                <span>내 생각이 연결되고 있어요</span>
                <button
                  className="icon-button tiny"
                  aria-label="흐름 크게 보기"
                  onClick={() => setView("flow")}
                >
                  <Maximize2 size={14} />
                </button>
              </div>
              <div className="flow-preview">
                <div className="flow-terminal">시작</div>
                {renderFlow(blocks, true)}
                <div className="flow-connector" />
                <div className="flow-terminal end">끝</div>
              </div>
              <div className="legend">
                <span>
                  <i className="legend-sequence" />
                  순차
                </span>
                <span>
                  <i className="legend-condition" />
                  선택
                </span>
                <span>
                  <i className="legend-repeat" />
                  반복
                </span>
              </div>
              <div className="structure-counts">
                <div>
                  <strong>{analysis.sequences}</strong>
                  <span>순차</span>
                </div>
                <div>
                  <strong>{analysis.conditions}</strong>
                  <span>선택</span>
                </div>
                <div>
                  <strong>{analysis.repeats}</strong>
                  <span>반복</span>
                </div>
              </div>
            </section>
            <section className="concept-card">
              <div className="concept-heading">
                <BookOpen size={16} />
                <h2>오늘의 개념 한 조각</h2>
                <Sparkles size={15} />
              </div>
              <div className="concept-tabs" aria-label="개념 선택">
                {(["sequence", "condition", "repeat"] as BlockType[]).map(
                  (type) => (
                    <button
                      key={type}
                      className={concept === type ? "active" : ""}
                      onClick={() => setConcept(type)}
                    >
                      {TYPE_LABEL[type]}
                    </button>
                  ),
                )}
              </div>
              <h3>{CONCEPTS[concept].title}</h3>
              <p>{CONCEPTS[concept].description}</p>
              <button
                className="concept-more"
                onClick={() => setModal("guide")}
              >
                예시와 함께 알아보기
                <ArrowRight size={13} />
              </button>
            </section>
            <button
              className="check-button"
              onClick={() => {
                setChecked(true);
                setToast(
                  "구조를 점검했어요. 목적에 맞는 순서인지는 직접 실행하며 확인해 보세요.",
                );
              }}
            >
              <CheckCheck size={17} />
              <span>내 알고리즘 점검하기</span>
              <ChevronRight size={16} />
            </button>
            {checked && (
              <section className="feedback-panel" aria-live="polite">
                <h3>
                  <Lightbulb size={15} />
                  함께 살펴볼까요?
                </h3>
                {analysis.feedback.map((feedback, i) => (
                  <div key={i} className={`feedback-item ${feedback.kind}`}>
                    <strong>{feedback.title}</strong>
                    <p>{feedback.message}</p>
                  </div>
                ))}
                <p className="feedback-footnote">
                  문장의 목적에 맞는 정답인지는 자동 판정하지 않아요. 흐름을
                  보며 설명해 보세요.
                </p>
              </section>
            )}
          </aside>
        </div>
        <section className="bottom-strip">
          <div className="bottom-message">
            <span className="bottom-icon">
              <Sprout size={22} />
            </span>
            <div>
              <strong>작은 순서 하나에도, 나만의 생각이 담겨 있어요.</strong>
              <p>
                완성한 알고리즘을 저장하고, 다음에 다시 이어서 생각해 보세요.
              </p>
            </div>
          </div>
          <button className="save-button" onClick={saveRecord}>
            <Save size={16} />
            학습 기록에 저장
          </button>
        </section>
        <input
          ref={fileRef}
          className="visually-hidden"
          type="file"
          accept=".json,application/json"
          aria-label="알고리즘 JSON 파일"
          onChange={(event) => void importFile(event.target.files?.[0])}
        />
        <footer>
          <span className="footer-brand">
            <Workflow size={14} />
            알고랩
          </span>
          <span>생각하는 힘을 키우는 작은 실험실</span>
          <span className="footer-storage">
            <span />
            {storageAvailable
              ? "학습 내용은 이 브라우저에만 저장돼요"
              : "파일로 내려받아 학습 내용을 보관해 주세요"}
          </span>
        </footer>
      </main>
      {toast && (
        <div className="toast" role="status">
          <span>
            <Check size={15} />
          </span>
          {toast}
          <button
            className="icon-button tiny"
            aria-label="알림 닫기"
            onClick={() => setToast("")}
          >
            <X size={14} />
          </button>
        </div>
      )}
      {modal && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setModal(null);
          }}
        >
          <div
            className={`modal ${modal === "records" ? "records-modal" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            tabIndex={-1}
            ref={modalRef}
          >
            <button
              className="modal-close icon-button"
              aria-label="닫기"
              onClick={() => setModal(null)}
            >
              <X size={21} />
            </button>
            <div className="modal-eyebrow">
              ALGO LAB · {modal === "guide" ? "LEARNING GUIDE" : "MY LEARNING"}
            </div>
            <h2 id="modal-title">
              {modal === "guide"
                ? "생각을 연결하는 세 가지 방법"
                : "차곡차곡, 나의 학습 기록"}
            </h2>
            {modal === "guide" ? (
              <>
                <p className="modal-description">
                  어려운 코드 없이도 알고리즘을 만들 수 있어요.
                  <br />
                  먼저 행동을 나누고, 목적에 맞게 연결해 보세요.
                </p>
                <div className="guide-steps">
                  <span>
                    <i>1</i>문장 적기
                  </span>
                  <ArrowRight size={14} />
                  <span>
                    <i>2</i>블록 배치하기
                  </span>
                  <ArrowRight size={14} />
                  <span>
                    <i>3</i>실행하며 비교하기
                  </span>
                </div>
                <div className="guide-concepts">
                  {(["sequence", "condition", "repeat"] as BlockType[]).map(
                    (type) => {
                      const Icon = TYPE_ICON[type];
                      return (
                        <article key={type} className={`guide-concept ${type}`}>
                          <span className={`type-label ${type}`}>
                            <Icon size={14} />
                            {TYPE_LABEL[type]}
                          </span>
                          <h3>{CONCEPTS[type].title}</h3>
                          <p>{CONCEPTS[type].description}</p>
                          <div className="guide-example">
                            {CONCEPTS[type].example.map((text, i) => (
                              <div key={text}>
                                {i > 0 && <ArrowDown size={12} />}
                                <span>{text}</span>
                              </div>
                            ))}
                          </div>
                        </article>
                      );
                    },
                  )}
                </div>
                <div className="guide-note">
                  <Lightbulb size={19} />
                  <p>
                    조건은 참·거짓 버튼으로, 반복 횟수는 숫자로 바꿔 볼 수
                    있어요. 문장 분해는 표현에 따른 규칙을 사용하므로 학생이
                    뜻을 확인하고 수정하는 과정이 필요해요.
                  </p>
                </div>
                <button
                  className="primary-button modal-primary"
                  onClick={() => setModal(null)}
                >
                  직접 만들어 볼게요
                  <ArrowRight size={15} />
                </button>
              </>
            ) : (
              <>
                <p className="modal-description">
                  이 브라우저에 저장한 알고리즘이에요. 최근 20개까지 보관해요.
                  <br />
                  파일로 보관한 알고리즘도 다시 불러올 수 있어요.
                </p>
                <button
                  className="secondary-button import-button"
                  onClick={() => fileRef.current?.click()}
                >
                  <Upload size={14} />
                  내려받은 파일 불러오기
                </button>
                {!records.length ? (
                  <div className="records-empty">
                    <div>
                      <History size={30} />
                    </div>
                    <h3>첫 번째 생각을 기다리고 있어요</h3>
                    <p>알고리즘을 만든 뒤 ‘학습 기록에 저장’을 눌러 주세요.</p>
                    <button
                      className="secondary-button"
                      onClick={() => setModal(null)}
                    >
                      학습 공간으로
                      <ArrowRight size={14} />
                    </button>
                  </div>
                ) : (
                  <div className="records-list">
                    {records.map((record) => (
                      <article key={record.id}>
                        <span className="record-icon">
                          <Workflow size={20} />
                        </span>
                        <div>
                          <h3>{record.title}</h3>
                          <p>
                            <Clock3 size={12} />
                            {new Date(record.createdAt).toLocaleString(
                              "ko-KR",
                              {
                                month: "long",
                                day: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              },
                            )}{" "}
                            · {analyzeAlgorithm(record.blocks).totalSteps}개
                            행동
                          </p>
                        </div>
                        <button
                          className="secondary-button"
                          onClick={() => {
                            setPrompt(record.prompt);
                            setBlocks(instantiateBlocks(record.blocks));
                            setChallengeId("");
                            setModal(null);
                            setView("edit");
                            setToast("저장한 알고리즘을 불러왔어요.");
                          }}
                        >
                          이어하기
                          <ArrowRight size={13} />
                        </button>
                        <button
                          className="icon-button delete"
                          aria-label={`${record.title} 기록 삭제`}
                          onClick={() => deleteRecord(record.id)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </article>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
