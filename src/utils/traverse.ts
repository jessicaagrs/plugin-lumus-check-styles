import type { ScanOptions } from "../types";

export type NodeVisitor = (node: SceneNode) => void;

export function getScopeRoots(options: ScanOptions): SceneNode[] {
  return options.scope === "selection"
    ? [...figma.currentPage.selection]
    : [...figma.currentPage.children];
}

const CHUNK_SIZE = 500;

// Varredura iterativa com chunking: cede o event loop a cada lote de nós
// para não travar a UI do Figma em páginas grandes.
export async function traverse(
  roots: readonly SceneNode[],
  visitor: NodeVisitor,
  visibleOnly: boolean,
  onProgress?: (processed: number) => void
): Promise<void> {
  const stack: SceneNode[] = [...roots];
  let processed = 0;

  while (stack.length > 0) {
    const node = stack.pop()!;
    if (visibleOnly && node.visible === false) continue;
    visitor(node);
    processed++;
    if ("children" in node) {
      for (const child of node.children) stack.push(child);
    }
    if (processed % CHUNK_SIZE === 0) {
      onProgress?.(processed);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
}
