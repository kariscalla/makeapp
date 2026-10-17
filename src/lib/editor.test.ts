import assert from "node:assert/strict";
import test from "node:test";
import type { AlgorithmBlock } from "./algorithm.ts";
import {
  insertBlock,
  moveBlock,
  removeBlock,
  updateBlock,
  validateBlocks,
} from "./editor.ts";

function block(id: string, children: AlgorithmBlock[] = []): AlgorithmBlock {
  return {
    id,
    type: children.length ? "repeat" : "sequence",
    text: id,
    children,
    repeatCount: 3,
    conditionMet: true,
  };
}

test("nested updates and removals preserve the input and unrelated branches", () => {
  const child = block("child");
  const untouched = block("other");
  const tree = [block("parent", [child]), untouched];
  const snapshot = JSON.stringify(tree);
  const updated = updateBlock(tree, "child", { text: "새 단계" });
  assert.equal(updated[0].children[0].text, "새 단계");
  assert.equal(updated[1], untouched);
  assert.notEqual(updated[0], tree[0]);
  assert.equal(JSON.stringify(tree), snapshot);
  assert.equal(updateBlock(tree, "unknown", { text: "x" }), tree);
  assert.equal(updateBlock(tree, "child", { text: child.text }), tree);
  const removed = removeBlock(tree, "child");
  assert.deepEqual(removed[0].children, []);
  assert.equal(removed[1], untouched);
  assert.equal(removeBlock(tree, "unknown"), tree);
  assert.equal(JSON.stringify(tree), snapshot);
});

test("insert supports root and nested positions while rejecting missing parents and duplicate IDs", () => {
  const tree = [block("parent", [block("first")])];
  assert.deepEqual(
    insertBlock(tree, block("root"), null, 0).map((node) => node.id),
    ["root", "parent"],
  );
  assert.deepEqual(
    insertBlock(tree, block("second"), "parent")
      .at(0)
      ?.children.map((node) => node.id),
    ["first", "second"],
  );
  assert.equal(insertBlock(tree, block("new"), "missing"), tree);
  assert.equal(insertBlock(tree, block("first"), null), tree);
  assert.equal(insertBlock(tree, block("new", [block("first")]), null), tree);
  assert.equal(insertBlock(tree, block("new"), null, -1), tree);
  assert.equal(insertBlock(tree, block("new"), null, 2), tree);
});

test("same-parent moves interpret indices against the original sibling list", () => {
  const tree = [block("a"), block("b"), block("c"), block("d")];
  assert.deepEqual(
    moveBlock(tree, "a", null, 4).map((node) => node.id),
    ["b", "c", "d", "a"],
  );
  assert.deepEqual(
    moveBlock(tree, "a", null, 2).map((node) => node.id),
    ["b", "a", "c", "d"],
  );
  assert.deepEqual(
    moveBlock(tree, "d", null, 1).map((node) => node.id),
    ["a", "d", "b", "c"],
  );
  assert.equal(moveBlock(tree, "b", null, 1), tree);
  assert.equal(moveBlock(tree, "b", null, 2), tree);
  assert.deepEqual(
    tree.map((node) => node.id),
    ["a", "b", "c", "d"],
  );
});

test("moves preserve subtrees across parents and reject cycles without losing the source", () => {
  const leaf = block("leaf");
  const branch = block("branch", [leaf]);
  const tree = [block("left", [branch]), block("right", [block("target")])];
  const moved = moveBlock(tree, "branch", "right", 0);
  assert.deepEqual(moved[0].children, []);
  assert.equal(moved[1].children[0], branch);
  assert.equal(moved[1].children[0].children[0], leaf);
  assert.equal(moveBlock(tree, "left", "leaf", 0), tree);
  assert.equal(moveBlock(tree, "left", "left", 0), tree);
  assert.equal(moveBlock(tree, "branch", "missing", 0), tree);
  assert.equal(moveBlock(tree, "missing", null, 0), tree);
  assert.equal(moveBlock(tree, "branch", null, Number.NaN), tree);
  assert.equal(moveBlock(tree, "branch", null, 99), tree);
});

test("validation accepts complete trees and enforces node, text, ID and nesting bounds", () => {
  assert.equal(validateBlocks([]), true);
  assert.equal(validateBlocks([block("parent", [block("child")])]), true);
  assert.equal(
    validateBlocks(Array.from({ length: 200 }, (_, i) => block(String(i)))),
    true,
  );
  assert.equal(
    validateBlocks(Array.from({ length: 201 }, (_, i) => block(String(i)))),
    false,
  );
  assert.equal(validateBlocks([block("same"), block("same")]), false);
  assert.equal(
    validateBlocks([{ ...block("text"), text: "a".repeat(2000) }]),
    true,
  );
  assert.equal(
    validateBlocks([{ ...block("text"), text: "a".repeat(2001) }]),
    false,
  );
  let nested = block("level-8");
  for (let level = 7; level > 0; level -= 1)
    nested = block(`level-${level}`, [nested]);
  assert.equal(validateBlocks([nested]), true);
  assert.equal(validateBlocks([block("too-deep", [nested])]), false);
});

test("validation rejects unknown shapes, prototypes, accessors, sparse arrays and cycles", () => {
  const invalid: unknown[] = [
    null,
    {},
    "text",
    [null],
    [{ ...block("a"), extra: true }],
    [{ ...block("a"), type: "unknown" }],
    [{ ...block("a"), repeatCount: 0 }],
    [{ ...block("a"), repeatCount: 21 }],
    [{ ...block("a"), repeatCount: 1.5 }],
    [{ ...block("a"), repeatCount: Number.NaN }],
    [{ ...block("a"), conditionMet: "yes" }],
    [{ ...block("a"), id: "" }],
    [{ ...block("a"), children: {} }],
    new Array(2),
  ];
  for (const value of invalid) assert.equal(validateBlocks(value), false);
  assert.equal(
    validateBlocks([
      Object.assign(Object.create({ inherited: true }), block("prototype")),
    ]),
    false,
  );
  const getter = block("getter");
  Object.defineProperty(getter, "text", {
    get() {
      throw new Error("must not read accessor");
    },
  });
  assert.equal(validateBlocks([getter]), false);
  const cycle = block("cycle");
  cycle.children.push(cycle);
  assert.equal(validateBlocks([cycle]), false);
  const symbol = block("symbol");
  Object.defineProperty(symbol, Symbol("extra"), { value: true });
  assert.equal(validateBlocks([symbol]), false);
  const proxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error("hostile proxy");
      },
    },
  );
  assert.equal(validateBlocks([proxy]), false);
});

test("moves that exceed the storage depth limit leave the entire original tree intact", () => {
  const moving = block("moving", [block("moving-child")]);
  let nested = block("level-8");
  for (let level = 7; level > 0; level -= 1)
    nested = block(`level-${level}`, [nested]);
  const tree = [moving, nested];
  assert.equal(moveBlock(tree, "moving", "level-8", 0), tree);
  assert.equal(insertBlock(tree, block("extra"), "level-8"), tree);
});
