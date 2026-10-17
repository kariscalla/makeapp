import test from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES,
  analyzeAlgorithm,
  flattenExecution,
  instantiateBlocks,
  parseSentence,
} from "./algorithm.ts";
import { validateBlocks } from "./editor.ts";

test("Korean sentences become ordered actions with nested condition and repeat bodies", () => {
  const blocks = parseSentence(
    "일어난다. 준비물을 3번 확인한다. 비가 오면, 우산을 챙긴다. 학교에 간다.",
  );
  assert.deepEqual(
    blocks.map((item) => item.type),
    ["sequence", "repeat", "condition", "sequence"],
  );
  assert.equal(blocks[1].repeatCount, 3);
  assert.equal(blocks[1].children[0].text, "준비물을 확인한다");
  assert.equal(blocks[2].text, "비가 오면");
  assert.equal(blocks[2].children[0].text, "우산을 챙긴다");
});

test("Korean connectors separate actions without turning 화면 into a condition", () => {
  const blocks = parseSentence(
    "일어나서 세수하고 아침을 먹는다. 화면 열기. 라면 끓이기.",
  );
  assert.equal(blocks.length, 5);
  assert.ok(blocks.every((item) => item.type === "sequence"));
  assert.equal(blocks[0].text, "일어나기");
  assert.equal(blocks[1].text, "세수하기");
});

test("numbered and bulleted lists do not create actions for list markers", () => {
  const blocks = parseSentence(
    "1. 손을 씻는다.\n2) 자리에 앉는다.\n- 책을 펼친다.",
  );
  assert.deepEqual(
    blocks.map((item) => item.text),
    ["손을 씻는다", "자리에 앉는다", "책을 펼친다"],
  );
});

test("English explicit conditions and repetitions use the same execution model", () => {
  const blocks = parseSentence(
    "Wash hands. If it rains, take an umbrella. Repeat 2 times: check the bag.",
  );
  assert.deepEqual(
    blocks.map((item) => item.type),
    ["sequence", "condition", "repeat"],
  );
  assert.equal(blocks[1].children[0].text, "take an umbrella");
  assert.equal(blocks[2].children[0].text, "check the bag");
  assert.equal(blocks[2].repeatCount, 2);
  assert.equal(analyzeAlgorithm(blocks).totalSteps, 4);
});

test("a false condition skips all nested actions and retains the condition header", () => {
  const blocks = parseSentence("비가 오면 우산을 2번 확인한다. 출발한다.");
  blocks[0].conditionMet = false;
  const execution = flattenExecution(blocks);
  assert.deepEqual(
    execution.map((item) => item.text),
    ["비가 오면", "출발한다"],
  );
  assert.equal(analyzeAlgorithm(blocks).totalSteps, 1);
});

test("nested loops replay actions in order with depth and one-based iterations", () => {
  const blocks = parseSentence("2번 반복: 비가 오면 우산을 챙긴다.");
  const execution = flattenExecution(blocks);
  assert.deepEqual(
    execution.map(({ type, depth, iteration }) => ({ type, depth, iteration })),
    [
      { type: "repeat", depth: 0, iteration: undefined },
      { type: "condition", depth: 1, iteration: 1 },
      { type: "sequence", depth: 2, iteration: 1 },
      { type: "condition", depth: 1, iteration: 2 },
      { type: "sequence", depth: 2, iteration: 2 },
    ],
  );
  assert.equal(analyzeAlgorithm(blocks).totalSteps, 2);
});

test("repeated action phrases keep their object and zero repeats use the editor minimum", () => {
  const blocks = parseSentence(
    "책상 닦기를 4번 반복한다. 0번 반복: 박수를 친다.",
  );
  assert.equal(blocks[0].children[0].text, "책상 닦기");
  assert.equal(blocks[1].repeatCount, 1);
  assert.equal(analyzeAlgorithm(blocks).totalSteps, 5);
  assert.ok(validateBlocks(blocks));
});

test("cloning templates changes every id and does not share mutable descendants", () => {
  const original = CHALLENGES[0].blocks;
  const snapshot = JSON.stringify(original);
  const cloned = instantiateBlocks(original);
  assert.notEqual(cloned[0].id, original[0].id);
  assert.notEqual(cloned[3].children[0].id, original[3].children[0].id);
  cloned[3].children[0].text = "수정한 행동";
  cloned[2].conditionMet = false;
  assert.equal(JSON.stringify(original), snapshot);
});

test("template prompts parse into the intended structures and action counts", () => {
  for (const challenge of CHALLENGES) {
    const parsed = analyzeAlgorithm(parseSentence(challenge.prompt));
    const template = analyzeAlgorithm(challenge.blocks);
    assert.deepEqual(
      [parsed.sequences, parsed.conditions, parsed.repeats, parsed.totalSteps],
      [
        template.sequences,
        template.conditions,
        template.repeats,
        template.totalSteps,
      ],
      challenge.title,
    );
  }
});

test("analysis counts structure separately from actual repeated actions", () => {
  const analysis = analyzeAlgorithm(CHALLENGES[0].blocks);
  assert.deepEqual(
    [
      analysis.sequences,
      analysis.conditions,
      analysis.repeats,
      analysis.totalSteps,
    ],
    [5, 1, 1, 7],
  );
  assert.ok(analysis.feedback.some((item) => item.title.includes("조건")));
  assert.ok(analysis.feedback.some((item) => item.title.includes("반복")));
});

test("chronology guidance is a contextual hint and never an automatic error grade", () => {
  const analysis = analyzeAlgorithm(parseSentence("신발을 신는다. 세수한다."));
  const hint = analysis.feedback.find(
    (item) => item.title === "준비 순서를 살펴볼까요?",
  );
  assert.equal(hint?.kind, "tip");
  assert.match(hint?.message ?? "", /목적과 상황/);
});

test("empty input and empty structures provide actionable feedback", () => {
  assert.deepEqual(parseSentence(" \n... "), []);
  assert.equal(analyzeAlgorithm([]).totalSteps, 0);
  const analysis = analyzeAlgorithm(parseSentence("비가 오면. 3번 반복한다."));
  assert.equal(analysis.sequences, 0);
  assert.ok(
    analysis.feedback.some(
      (item) => item.title === "안쪽에 할 일을 넣어 보세요",
    ),
  );
});

test("large nested repeats stop within the documented preview budget", () => {
  const blocks = parseSentence("20번 반복: 20번 반복: 20번 반복: 박수를 친다.");
  assert.equal(flattenExecution(blocks).length, 500);
  assert.ok(
    analyzeAlgorithm(blocks).feedback.some(
      (item) => item.title === "미리보기 범위를 확인해 주세요",
    ),
  );
});

test("Korean temporal conditions keep their action inside the condition", () => {
  const blocks = parseSentence(
    "학교에 갈 때 신발을 신는다. 비가 올 때에는 우산을 챙긴다.",
  );
  assert.equal(blocks[0].type, "condition");
  assert.equal(blocks[0].text, "학교에 갈 때");
  assert.equal(blocks[0].children[0].text, "신발을 신는다");
  assert.equal(blocks[1].type, "condition");
  assert.equal(blocks[1].text, "비가 올 때에는");
  assert.equal(blocks[1].children[0].text, "우산을 챙긴다");
});

test("long action input stays inside editor limits without losing its first 3000 characters", () => {
  const source = "가".repeat(4000);
  const blocks = parseSentence(source);
  assert.ok(validateBlocks(blocks));
  assert.ok(blocks.every((item) => item.text.length <= 300));
  assert.equal(blocks.map((item) => item.text).join(""), source.slice(0, 3000));
});

test("block and nesting limits always produce a movable and persistable editor tree", () => {
  const sources = [
    "가. ".repeat(400),
    `${"2번 반복: ".repeat(20)}손을 씻는다.`,
  ];
  for (const source of sources) {
    const blocks = parseSentence(source);
    const analysis = analyzeAlgorithm(blocks);
    assert.ok(validateBlocks(blocks));
    assert.ok(
      analysis.sequences + analysis.conditions + analysis.repeats <= 100,
    );
    assert.ok(
      analysis.feedback.some(
        (item) => item.title === "긴 문장은 나누어 연습해 보세요",
      ),
    );
  }
});
