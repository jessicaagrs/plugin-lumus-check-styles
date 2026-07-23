import type { ContrastResult } from "../types";
import { contrastRatio, isLargeText, wcagPasses } from "./wcag";
import { apcaContrast, apcaChecks } from "./apca";
import { suggestColors } from "./suggestions";
import { rgbToHex } from "../utils/color-format";

interface ResolvedColor {
  rgb: RGB;
  source: string;
  warning?: string;
}

function firstSolid(paints: readonly Paint[] | typeof figma.mixed | undefined): SolidPaint | null {
  if (!paints || paints === figma.mixed) return null;
  return (
    (paints as readonly Paint[]).find(
      (p): p is SolidPaint => p.type === "SOLID" && p.visible !== false
    ) ?? null
  );
}

function firstGradient(paints: readonly Paint[] | typeof figma.mixed | undefined): GradientPaint | null {
  if (!paints || paints === figma.mixed) return null;
  return (
    (paints as readonly Paint[]).find(
      (p): p is GradientPaint => p.type.startsWith("GRADIENT_") && p.visible !== false
    ) ?? null
  );
}

// Composição sobre branco para paints semitransparentes (aproximação v1).
function solidToRgb(paint: SolidPaint): RGB {
  const a = (paint.opacity ?? 1) * ("a" in paint.color ? 1 : 1);
  const over = (c: number) => c * a + 1 * (1 - a);
  return { r: over(paint.color.r), g: over(paint.color.g), b: over(paint.color.b) };
}

function foregroundOf(node: SceneNode): ResolvedColor | null {
  if (node.type === "TEXT") {
    if (node.fills === figma.mixed) {
      const segments = node.getStyledTextSegments(["fills"]);
      for (const seg of segments) {
        const solid = firstSolid(seg.fills);
        if (solid) return { rgb: solidToRgb(solid), source: "texto (1º trecho)" };
      }
      return null;
    }
    const solid = firstSolid(node.fills as readonly Paint[]);
    return solid ? { rgb: solidToRgb(solid), source: "texto" } : null;
  }
  if ("fills" in node) {
    const solid = firstSolid(node.fills);
    if (solid) return { rgb: solidToRgb(solid), source: "fill" };
  }
  if ("strokes" in node) {
    const solid = firstSolid(node.strokes);
    if (solid) return { rgb: solidToRgb(solid), source: "stroke" };
  }
  return null;
}

function boxesIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

// Pior stop de um gradiente: o de menor contraste contra o foreground.
function worstGradientStop(paint: GradientPaint, fg: RGB): RGB {
  let worst: RGB = paint.gradientStops[0].color;
  let worstRatio = Infinity;
  for (const stop of paint.gradientStops) {
    const ratio = contrastRatio(fg, stop.color);
    if (ratio < worstRatio) {
      worstRatio = ratio;
      worst = stop.color;
    }
  }
  return { r: worst.r, g: worst.g, b: worst.b };
}

function backgroundOf(node: SceneNode, fg: RGB): ResolvedColor {
  // Passo 1 — cadeia de ancestrais com fill sólido visível.
  let current: BaseNode | null = node.parent;
  while (current && current.type !== "PAGE") {
    if ("fills" in current && current.fills !== figma.mixed) {
      const paints = current.fills as readonly Paint[];
      const solid = paints.find(
        (p): p is SolidPaint => p.type === "SOLID" && p.visible !== false
      );
      if (solid) return { rgb: solidToRgb(solid), source: `frame pai "${current.name}"` };
      const gradient = paints.find(
        (p): p is GradientPaint => p.type.startsWith("GRADIENT_") && p.visible !== false
      );
      if (gradient) {
        return {
          rgb: worstGradientStop(gradient, fg),
          source: `gradiente em "${current.name}" (pior stop)`,
          warning: "O fundo é um gradiente: o cálculo usa o stop de pior contraste.",
        };
      }
      const image = paints.find((p) => p.type === "IMAGE" && p.visible !== false);
      if (image) {
        return {
          rgb: { r: 1, g: 1, b: 1 },
          source: `imagem em "${current.name}"`,
          warning:
            "O fundo é uma imagem: selecione 2 camadas (texto + fundo) para comparar diretamente.",
        };
      }
    }
    current = current.parent;
  }

  // Passo 2 — irmãos sobrepostos atrás do nó (ordem z) com fill sólido.
  const box = node.absoluteBoundingBox;
  const parent = node.parent;
  if (box && parent && "children" in parent) {
    const siblings = parent.children;
    const myIndex = siblings.indexOf(node as SceneNode);
    for (let i = myIndex - 1; i >= 0; i--) {
      const sib = siblings[i];
      if (sib.visible === false || !sib.absoluteBoundingBox) continue;
      if (!boxesIntersect(box, sib.absoluteBoundingBox)) continue;
      if ("fills" in sib) {
        const solid = firstSolid(sib.fills);
        if (solid) return { rgb: solidToRgb(solid), source: `camada "${sib.name}" (atrás)` };
        const gradient = firstGradient(sib.fills);
        if (gradient) {
          return {
            rgb: worstGradientStop(gradient, fg),
            source: `gradiente em "${sib.name}" (pior stop)`,
            warning: "O fundo é um gradiente: o cálculo usa o stop de pior contraste.",
          };
        }
      }
    }
  }

  // Passo 3 — fundo da página.
  const pageBg = figma.currentPage.backgrounds.find(
    (p): p is SolidPaint => p.type === "SOLID"
  );
  return { rgb: pageBg?.color ?? { r: 1, g: 1, b: 1 }, source: "página" };
}

export function checkContrast(selection: readonly SceneNode[]): ContrastResult | { error: string } {
  if (selection.length === 0) {
    return { error: "Selecione uma camada (ou duas) para verificar o contraste." };
  }

  let fg: ResolvedColor | null = null;
  let bg: ResolvedColor;
  let textNode: TextNode | null = null;
  let fgNodeId: string | null = null;

  if (selection.length >= 2) {
    // 2 camadas: comparação direta. Texto (ou a menor área) é o foreground.
    const [a, b] = selection;
    const area = (n: SceneNode) =>
      n.absoluteBoundingBox ? n.absoluteBoundingBox.width * n.absoluteBoundingBox.height : Infinity;
    let fgNode: SceneNode;
    let bgNode: SceneNode;
    if (a.type === "TEXT" && b.type !== "TEXT") [fgNode, bgNode] = [a, b];
    else if (b.type === "TEXT" && a.type !== "TEXT") [fgNode, bgNode] = [b, a];
    else [fgNode, bgNode] = area(a) <= area(b) ? [a, b] : [b, a];

    fg = foregroundOf(fgNode);
    if (!fg) return { error: `A camada "${fgNode.name}" não tem cor sólida para comparar.` };
    fgNodeId = fgNode.id;
    if (fgNode.type === "TEXT") textNode = fgNode;

    const bgSolid = "fills" in bgNode ? firstSolid(bgNode.fills) : null;
    if (bgSolid) {
      bg = { rgb: solidToRgb(bgSolid), source: `camada "${bgNode.name}"` };
    } else {
      const bgGradient = "fills" in bgNode ? firstGradient(bgNode.fills) : null;
      if (bgGradient) {
        bg = {
          rgb: worstGradientStop(bgGradient, fg.rgb),
          source: `gradiente em "${bgNode.name}" (pior stop)`,
          warning: "O fundo é um gradiente: o cálculo usa o stop de pior contraste.",
        };
      } else {
        return { error: `A camada "${bgNode.name}" não tem fill sólido ou gradiente para usar como fundo.` };
      }
    }
  } else {
    const node = selection[0];
    fg = foregroundOf(node);
    if (!fg) return { error: `A camada "${node.name}" não tem cor sólida para verificar.` };
    fgNodeId = node.id;
    if (node.type === "TEXT") textNode = node;
    bg = backgroundOf(node, fg.rgb);
  }

  const ratio = contrastRatio(fg.rgb, bg.rgb);
  const lc = apcaContrast(fg.rgb, bg.rgb);

  let large = false;
  if (textNode) {
    const fontSize = textNode.fontSize === figma.mixed ? 16 : (textNode.fontSize as number);
    const fontWeight = textNode.fontWeight === figma.mixed ? 400 : (textNode.fontWeight as number);
    large = isLargeText(fontSize, fontWeight);
  }

  return {
    foreground: { hex: rgbToHex(fg.rgb), source: fg.source, nodeId: fgNodeId },
    background: { hex: rgbToHex(bg.rgb), source: bg.source },
    lc: +lc.toFixed(0),
    apca: apcaChecks(lc),
    ratio: +ratio.toFixed(2),
    isLargeText: large,
    passes: wcagPasses(ratio),
    suggestions: suggestColors(fg.rgb, bg.rgb),
    warning: bg.warning ?? fg.warning ?? null,
  };
}
