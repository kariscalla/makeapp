import type { AlgorithmBlock } from "./algorithm.ts";

/** Replace a block without mutating it or unrelated branches. */
export function updateBlock(
  blocks: AlgorithmBlock[],
  id: string,
  patch: Partial<AlgorithmBlock>,
): AlgorithmBlock[] {
  let changed = false;
  const result = blocks.map((block) => {
    if (block.id === id) {
      const entries = Object.entries(patch) as [
        keyof AlgorithmBlock,
        unknown,
      ][];
      if (entries.every(([key, value]) => block[key] === value)) return block;
      changed = true;
      return { ...block, ...patch };
    }
    const children = updateBlock(block.children, id, patch);
    if (children === block.children) return block;
    changed = true;
    return { ...block, children };
  });
  return changed ? result : blocks;
}

/** Remove a block and its subtree; an unknown ID leaves the tree unchanged. */
export function removeBlock(
  blocks: AlgorithmBlock[],
  id: string,
): AlgorithmBlock[] {
  let changed = false;
  const result: AlgorithmBlock[] = [];
  for (const block of blocks) {
    if (block.id === id) {
      changed = true;
      continue;
    }
    const children = removeBlock(block.children, id);
    if (children === block.children) result.push(block);
    else {
      changed = true;
      result.push({ ...block, children });
    }
  }
  return changed ? result : blocks;
}

interface Location {
  block: AlgorithmBlock;
  parentId: string | null;
  index: number;
}

function locate(
  blocks: AlgorithmBlock[],
  id: string,
  parentId: string | null = null,
): Location | undefined {
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    if (block.id === id) return { block, parentId, index };
    const nested = locate(block.children, id, block.id);
    if (nested) return nested;
  }
  return undefined;
}

function validIndex(index: number, length: number): boolean {
  return Number.isInteger(index) && index >= 0 && index <= length;
}

/**
 * Insert before the supplied sibling index, or append when index is omitted.
 * Missing parents, invalid positions, and colliding IDs leave the tree unchanged.
 */
export function insertBlock(
  blocks: AlgorithmBlock[],
  block: AlgorithmBlock,
  parentId: string | null,
  index?: number,
): AlgorithmBlock[] {
  if (!validateBlocks([block])) return blocks;
  const candidateIds = new Set<string>();
  const collect = (nodes: AlgorithmBlock[]) => {
    for (const node of nodes) {
      candidateIds.add(node.id);
      collect(node.children);
    }
  };
  collect([block]);
  for (const id of candidateIds) {
    if (locate(blocks, id)) return blocks;
  }

  const parent =
    parentId === null ? undefined : locate(blocks, parentId)?.block;
  if (parentId !== null && !parent) return blocks;
  const siblings = parent ? parent.children : blocks;
  const position = index ?? siblings.length;
  if (!validIndex(position, siblings.length)) return blocks;
  const children = [
    ...siblings.slice(0, position),
    block,
    ...siblings.slice(position),
  ];
  const result = parent
    ? updateBlock(blocks, parent.id, { children })
    : children;
  return validateBlocks(result) ? result : blocks;
}

/**
 * Move a subtree before an ORIGINAL destination sibling index. For example,
 * moving index 0 to index 3 in [a,b,c] produces [b,c,a]. Moving into the moved
 * block itself or its descendants is rejected, preserving the original tree.
 */
export function moveBlock(
  blocks: AlgorithmBlock[],
  id: string,
  parentId: string | null,
  index: number,
): AlgorithmBlock[] {
  const source = locate(blocks, id);
  if (!source) return blocks;
  if (
    parentId === id ||
    (parentId !== null && locate(source.block.children, parentId))
  ) {
    return blocks;
  }
  const parent =
    parentId === null ? undefined : locate(blocks, parentId)?.block;
  if (parentId !== null && !parent) return blocks;
  const siblings = parent ? parent.children : blocks;
  if (!validIndex(index, siblings.length)) return blocks;
  const position =
    source.parentId === parentId && source.index < index ? index - 1 : index;
  if (source.parentId === parentId && source.index === position) return blocks;
  const withoutSource = removeBlock(blocks, id);
  const result = insertBlock(withoutSource, source.block, parentId, position);
  // A rejected insertion must never turn a failed move into a deletion.
  return result === withoutSource ? blocks : result;
}

const BLOCK_KEYS = [
  "id",
  "type",
  "text",
  "children",
  "repeatCount",
  "conditionMet",
] as const;

/** Validate untrusted saved data before it is allowed into the editor. */
export function validateBlocks(value: unknown): value is AlgorithmBlock[] {
  const ids = new Set<string>();
  const objects = new Set<object>();
  let count = 0;

  const visit = (input: unknown, depth: number): boolean => {
    if (
      !Array.isArray(input) ||
      Object.getPrototypeOf(input) !== Array.prototype
    )
      return false;
    if (
      input.length > 200 ||
      Reflect.ownKeys(input).length !== input.length + 1
    )
      return false;
    if (objects.has(input)) return false;
    objects.add(input);
    for (let index = 0; index < input.length; index += 1) {
      const slot = Object.getOwnPropertyDescriptor(input, String(index));
      if (!slot || !("value" in slot)) return false;
      const node: unknown = slot.value;
      if (
        depth > 8 ||
        ++count > 200 ||
        node === null ||
        typeof node !== "object"
      )
        return false;
      if (objects.has(node) || Object.getPrototypeOf(node) !== Object.prototype)
        return false;
      objects.add(node);
      if (Reflect.ownKeys(node).length !== BLOCK_KEYS.length) return false;
      const fields: Record<string, unknown> = Object.create(null) as Record<
        string,
        unknown
      >;
      for (const key of BLOCK_KEYS) {
        const descriptor = Object.getOwnPropertyDescriptor(node, key);
        if (!descriptor || !("value" in descriptor)) return false;
        fields[key] = descriptor.value;
      }
      if (
        typeof fields.id !== "string" ||
        fields.id.length === 0 ||
        fields.id.length > 200
      )
        return false;
      if (ids.has(fields.id)) return false;
      ids.add(fields.id);
      if (!["sequence", "condition", "repeat"].includes(fields.type as string))
        return false;
      if (typeof fields.text !== "string" || fields.text.length > 2000)
        return false;
      if (
        typeof fields.repeatCount !== "number" ||
        !Number.isInteger(fields.repeatCount) ||
        fields.repeatCount < 1 ||
        fields.repeatCount > 20
      )
        return false;
      if (
        typeof fields.conditionMet !== "boolean" ||
        !visit(fields.children, depth + 1)
      )
        return false;
    }
    return true;
  };

  try {
    return visit(value, 1);
  } catch {
    // Proxies and exotic objects can throw while their shape is inspected.
    return false;
  }
}
