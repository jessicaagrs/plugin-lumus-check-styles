import type { ColorEntry, ScanOptions } from "../types";
import { getScopeRoots, traverse } from "../utils/traverse";
import { rgbToHex, paintToRgba } from "../utils/color-format";
import { resolvePaintName } from "../utils/style-name";

type PendingPaint = {
  paint: SolidPaint;
  source: "fill" | "stroke" | "text";
  nodeId: string;
  styleId: string | typeof figma.mixed | undefined;
};

export async function extractColors(options: ScanOptions): Promise<ColorEntry[]> {
  const pending: PendingPaint[] = [];

  const collectPaints = (
    paints: readonly Paint[] | typeof figma.mixed | undefined,
    source: "fill" | "stroke" | "text",
    nodeId: string,
    styleId: string | typeof figma.mixed | undefined
  ) => {
    if (!paints || paints === figma.mixed) return;
    for (const paint of paints) {
      if (paint.type === "SOLID" && paint.visible !== false && (paint.opacity ?? 1) > 0) {
        pending.push({ paint, source, nodeId, styleId });
      }
    }
  };

  await traverse(
    getScopeRoots(options),
    (node) => {
      if (node.type === "TEXT") {
        if (node.fills === figma.mixed || node.fillStyleId === figma.mixed) {
          // Texto com cores diferentes por trecho: captura cada segmento.
          const segments = node.getStyledTextSegments(["fills", "fillStyleId"]);
          for (const seg of segments) {
            collectPaints(seg.fills, "text", node.id, seg.fillStyleId);
          }
        } else {
          collectPaints(node.fills as readonly Paint[], "text", node.id, node.fillStyleId);
        }
      } else if ("fills" in node) {
        collectPaints(node.fills, "fill", node.id, "fillStyleId" in node ? node.fillStyleId : undefined);
      }
      if ("strokes" in node) {
        collectPaints(node.strokes, "stroke", node.id, "strokeStyleId" in node ? node.strokeStyleId : undefined);
      }
    },
    options.visibleOnly
  );

  const map = new Map<string, ColorEntry>();
  for (const { paint, source, nodeId, styleId } of pending) {
    const hex = rgbToHex(paint.color);
    const opacity = +(paint.opacity ?? 1).toFixed(2);
    const styleName = await resolvePaintName(paint, styleId);
    // A chave ignora o nome do estilo: a mesma cor com e sem estilo
    // vinculado é uma entrada só.
    const key = `${hex}-${opacity}`;

    let entry = map.get(key);
    if (!entry) {
      entry = {
        hex,
        rgb: paintToRgba({ ...paint, opacity: 1 }),
        rgba: paintToRgba(paint),
        opacity,
        styleName,
        sources: [],
        nodeIds: [],
        usageCount: 0,
      };
      map.set(key, entry);
    }
    if (!entry.styleName && styleName) entry.styleName = styleName;
    if (!entry.sources.includes(source)) entry.sources.push(source);
    if (!entry.nodeIds.includes(nodeId)) entry.nodeIds.push(nodeId);
    entry.usageCount++;
  }

  return [...map.values()].sort((a, b) => b.usageCount - a.usageCount);
}
