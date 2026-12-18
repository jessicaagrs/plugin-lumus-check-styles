import type { GradientEntry, GradientStop, ScanOptions } from "../types";
import { getScopeRoots, traverse } from "../utils/traverse";
import { rgbToHex } from "../utils/color-format";
import { resolvePaintName } from "../utils/style-name";

const LABELS: Record<GradientEntry["figmaType"], GradientEntry["label"]> = {
  GRADIENT_LINEAR: "Linear",
  GRADIENT_RADIAL: "Radial",
  GRADIENT_ANGULAR: "Angular",
  GRADIENT_DIAMOND: "Diamond",
};

// O Figma guarda a matriz camada → gradiente; a 1ª linha aponta na direção em
// que o gradiente avança. Ângulo CSS: 0deg = para cima, sentido horário.
// Ex.: o padrão do Figma (topo → base) é [[0, 1, 0], [-1, 0, 1]] → 180deg.
export function gradientAngleDeg(t: Transform): number {
  const dx = t[0][0];
  const dy = t[0][1];
  const rad = Math.atan2(dy, dx);
  const deg = (rad * 180) / Math.PI + 90;
  return Math.round(((deg % 360) + 360) % 360);
}

function stopToRgba(stop: ColorStop): string {
  const { r, g, b, a } = stop.color;
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${+a.toFixed(2)})`;
}

export function gradientToCss(paint: GradientPaint): string {
  const stops = paint.gradientStops
    .map((s) => `${stopToRgba(s)} ${Math.round(s.position * 100)}%`)
    .join(", ");

  switch (paint.type) {
    case "GRADIENT_LINEAR":
      return `linear-gradient(${gradientAngleDeg(paint.gradientTransform)}deg, ${stops})`;
    case "GRADIENT_RADIAL":
      return `radial-gradient(circle, ${stops})`;
    case "GRADIENT_ANGULAR":
      return `conic-gradient(from ${gradientAngleDeg(paint.gradientTransform)}deg, ${stops})`;
    case "GRADIENT_DIAMOND":
      // Sem equivalente CSS nativo; aproximação sinalizada na UI.
      return `radial-gradient(50% 50% at 50% 50%, ${stops})`;
  }
}

type PendingGradient = {
  paint: GradientPaint;
  source: "fill" | "stroke";
  nodeId: string;
  styleId: string | typeof figma.mixed | undefined;
};

export async function extractGradients(options: ScanOptions): Promise<GradientEntry[]> {
  const pending: PendingGradient[] = [];

  const collect = (
    paints: readonly Paint[] | typeof figma.mixed | undefined,
    source: "fill" | "stroke",
    nodeId: string,
    styleId: string | typeof figma.mixed | undefined
  ) => {
    if (!paints || paints === figma.mixed) return;
    for (const paint of paints) {
      if (paint.type.startsWith("GRADIENT_") && paint.visible !== false) {
        pending.push({ paint: paint as GradientPaint, source, nodeId, styleId });
      }
    }
  };

  await traverse(
    getScopeRoots(options),
    (node) => {
      if ("fills" in node) {
        collect(node.fills, "fill", node.id, "fillStyleId" in node ? node.fillStyleId : undefined);
      }
      if ("strokes" in node) {
        collect(node.strokes, "stroke", node.id, "strokeStyleId" in node ? node.strokeStyleId : undefined);
      }
    },
    options.visibleOnly
  );

  const map = new Map<string, GradientEntry>();
  for (const { paint, source, nodeId, styleId } of pending) {
    const css = gradientToCss(paint);
    const styleName = await resolvePaintName(paint, styleId);
    // A chave ignora o nome do estilo: o mesmo gradiente com e sem estilo
    // vinculado é uma entrada só.
    const key = css;

    let entry = map.get(key);
    if (!entry) {
      const hasAngle = paint.type === "GRADIENT_LINEAR" || paint.type === "GRADIENT_ANGULAR";
      const stops: GradientStop[] = paint.gradientStops.map((s) => ({
        hex: rgbToHex(s.color),
        rgba: stopToRgba(s),
        position: +(s.position * 100).toFixed(0),
      }));
      entry = {
        figmaType: paint.type as GradientEntry["figmaType"],
        label: LABELS[paint.type as GradientEntry["figmaType"]],
        stops,
        angleDeg: hasAngle ? gradientAngleDeg(paint.gradientTransform) : null,
        css,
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
