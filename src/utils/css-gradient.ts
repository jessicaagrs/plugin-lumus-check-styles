// Converte backgrounds CSS (gradientes linear/radial/conic, várias camadas,
// background-color e background-blend-mode) em paints do Figma.
// Inverso de gradientToCss (extractors/gradients.ts).
// ponytail: tamanhos/posições só em % ou palavras-chave e a caixa é tratada
// como quadrada (circle vira elipse em camadas retangulares); px/em exigiriam
// o tamanho da camada. Camadas url() (imagens, ruído SVG) são ignoradas.

import { hslToRgb } from "./color-format";

const NAMED: Record<string, RGBA> = {
  transparent: { r: 0, g: 0, b: 0, a: 0 },
  black: { r: 0, g: 0, b: 0, a: 1 },
  white: { r: 1, g: 1, b: 1, a: 1 },
};

const SIDES: Record<string, number> = {
  "to top": 0,
  "to top right": 45,
  "to right top": 45,
  "to right": 90,
  "to bottom right": 135,
  "to right bottom": 135,
  "to bottom": 180,
  "to bottom left": 225,
  "to left bottom": 225,
  "to left": 270,
  "to top left": 315,
  "to left top": 315,
};

const OPPOSITE: Record<string, string> = { top: "bottom", bottom: "top", left: "right", right: "left" };

const BLEND_MODES = new Set([
  "normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn",
  "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity",
]);

/** Divide por vírgulas de nível superior (ignora as de dentro de (...) e aspas). */
function splitTopLevel(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let cur = "";
  for (const ch of s) {
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

const VENDOR = /-(webkit|moz|ms|o)-/i;

/** Valor de uma declaração CSS (`prop: valor;`), respeitando aspas e parênteses. */
function declValue(css: string, prop: string): string | null {
  const re = new RegExp(`(?:^|[\\s;{])${prop}\\s*:`, "gi");
  const values: string[] = [];
  for (let m = re.exec(css); m; m = re.exec(css)) {
    let depth = 0;
    let quote = "";
    let i = m.index + m[0].length;
    const start = i;
    for (; i < css.length; i++) {
      const ch = css[i];
      if (quote) {
        if (ch === quote) quote = "";
      } else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === "(") depth++;
      else if (ch === ")") depth--;
      else if ((ch === ";" || ch === "}") && depth === 0) break;
    }
    values.push(css.slice(start, i).replace(/!important/i, "").trim());
    re.lastIndex = i;
  }
  // Como no CSS, vale a última declaração; fallbacks com prefixo de navegador
  // (-webkit-linear-gradient…) só contam se não houver versão padrão.
  const standard = values.filter((v) => !VENDOR.test(v));
  const last = standard[standard.length - 1] ?? values[values.length - 1];
  return last === undefined ? null : last.replace(new RegExp(VENDOR.source, "gi"), "");
}

function parseAngle(s: string): number | null {
  const m = /^(-?[\d.]+)(deg|turn|rad|grad)?$/.exec(s.trim());
  if (!m || (!m[2] && parseFloat(m[1]) !== 0)) return null;
  const v = parseFloat(m[1]);
  const deg = { deg: v, turn: v * 360, rad: (v * 180) / Math.PI, grad: v * 0.9 }[(m[2] ?? "deg") as "deg"];
  return ((deg % 360) + 360) % 360;
}

const channel = (s: string, max: number) =>
  s.endsWith("%") ? parseFloat(s) / 100 : parseFloat(s) / max;

export function parseCssColor(input: string): RGBA {
  const s = input.trim().toLowerCase();
  if (NAMED[s]) return NAMED[s];

  const hex = /^#([0-9a-f]{3,8})$/.exec(s);
  if (hex && [3, 4, 6, 8].includes(hex[1].length)) {
    let h = hex[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join("");
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) : 1 };
  }

  const fn = /^(rgba?|hsla?)\((.*)\)$/.exec(s);
  if (fn) {
    // Aceita "r, g, b, a" e "r g b / a".
    const args = fn[2].replace("/", " ").split(/[\s,]+/).filter(Boolean);
    if (args.length >= 3) {
      const a = args[3] !== undefined ? channel(args[3], 1) : 1;
      if (fn[1].startsWith("rgb")) {
        return { r: channel(args[0], 255), g: channel(args[1], 255), b: channel(args[2], 255), a };
      }
      const { r, g, b } = hslToRgb(
        (((parseFloat(args[0]) % 360) + 360) % 360) / 360,
        parseFloat(args[1]) / 100,
        parseFloat(args[2]) / 100
      );
      return { r, g, b, a };
    }
  }
  throw new Error(`Cor não suportada: "${input.trim()}"`);
}

/** "cor [pos] [pos2]" → stops; posições ausentes ficam null para interpolar. */
function parseStops(parts: string[]): ColorStop[] {
  const raw: Array<{ color: RGBA; position: number | null }> = [];
  for (const part of parts) {
    // A cor é a parte inicial (pode conter espaços dentro de parênteses).
    const m = /^((?:[a-z]+\([^)]*\))|#[0-9a-f]+|[a-z]+)\s*(.*)$/i.exec(part);
    if (!m) throw new Error(`Stop inválido: "${part}"`);
    const color = parseCssColor(m[1]);
    // Zero em qualquer unidade (0, 0px, 0em) é o início do gradiente = 0%.
    const positions = m[2]
      .split(/\s+/)
      .filter(Boolean)
      .map((p) => (/^-?0*\.?0+[a-z]*$/i.test(p) ? "0%" : p));
    if (positions.some((p) => !p.endsWith("%"))) {
      throw new Error(`Use posições em % nos stops: "${part}"`);
    }
    if (positions.length === 0) raw.push({ color, position: null });
    for (const p of positions) raw.push({ color, position: parseFloat(p) / 100 });
  }
  if (raw.length < 2) throw new Error("O gradiente precisa de pelo menos 2 cores.");

  // Regras do CSS: primeiro = 0, último = 1, ausentes interpolam entre vizinhos.
  if (raw[0].position === null) raw[0].position = 0;
  if (raw[raw.length - 1].position === null) raw[raw.length - 1].position = 1;
  for (let i = 1; i < raw.length; i++) {
    if (raw[i].position !== null) continue;
    let j = i;
    while (raw[j].position === null) j++;
    const start = raw[i - 1].position as number;
    const end = raw[j].position as number;
    for (let k = i; k < j; k++) raw[k].position = start + ((end - start) * (k - i + 1)) / (j - i + 1);
  }
  // Posições nunca recuam (regra do CSS).
  let max = 0;
  const stops = raw.map(({ color, position }) => {
    max = Math.min(Math.max(position as number, max), 1);
    return { color, position: max };
  });

  // O CSS interpola com alfa pré-multiplicado: "cor → transparent" só some,
  // sem escurecer. No Figma o RGB do stop transparente conta, então ele herda
  // o RGB dos vizinhos (um stop para cada lado, na mesma posição).
  const out: ColorStop[] = [];
  stops.forEach((s, i) => {
    if (s.color.a > 0) return void out.push(s);
    const sides = [stops[i - 1], stops[i + 1]].filter((n) => n && n.color.a > 0);
    if (sides.length === 0) return void out.push(s);
    for (const n of sides) out.push({ position: s.position, color: { ...n.color, a: 0 } });
  });
  return out;
}

/**
 * Matriz do Figma (espaço da camada → espaço do gradiente) para um ângulo CSS
 * (0deg = para cima, horário), girando em torno do centro. `length` estica o
 * eixo como o CSS faz no linear (0% e 100% tocam os cantos).
 */
function angleTransform(deg: number, length = 1): Transform {
  const rad = (deg * Math.PI) / 180;
  const ux = Math.sin(rad) / length;
  const uy = -Math.cos(rad) / length;
  const px = -uy;
  const py = ux;
  return [
    [ux, uy, 0.5 - (ux + uy) / 2],
    [px, py, 0.5 - (px + py) / 2],
  ];
}

const KEYWORD_POS: Record<string, ["x" | "y", number]> = {
  left: ["x", 0], right: ["x", 1], top: ["y", 0], bottom: ["y", 1],
};

/** "94% 95%", "top left", "center"… → centro normalizado (0–1). */
function parsePosition(s: string): { x: number; y: number } {
  const pos = { x: 0.5, y: 0.5 };
  const tokens = s.trim().split(/\s+/).filter(Boolean);
  tokens.forEach((t, i) => {
    if (KEYWORD_POS[t]) pos[KEYWORD_POS[t][0]] = KEYWORD_POS[t][1];
    else if (t.endsWith("%")) pos[i === 0 ? "x" : "y"] = parseFloat(t) / 100;
    else if (t !== "center") throw new Error(`Use % ou palavras-chave na posição: "${t}"`);
  });
  return pos;
}

/**
 * Radial: forma/tamanho/posição → matriz. O gradiente do Figma tem raio 0.5
 * centrado em (0.5, 0.5); escala/translada para o centro e raios do CSS.
 */
function radialTransform(config: string): Transform {
  const [sizePart, posPart = ""] = config.split(/\bat\b/);
  const { x, y } = parsePosition(posPart);
  const circle = /circle/.test(sizePart) || (!/ellipse/.test(sizePart) && !/%/.test(sizePart) && sizePart.trim() !== "");
  const near = { x: Math.min(x, 1 - x), y: Math.min(y, 1 - y) };
  const far = { x: Math.max(x, 1 - x), y: Math.max(y, 1 - y) };

  let rx: number;
  let ry: number;
  const explicit = sizePart.match(/[\d.]+%/g);
  if (explicit) {
    rx = parseFloat(explicit[0]) / 100;
    ry = parseFloat(explicit[1] ?? explicit[0]) / 100;
  } else if (/px|em/.test(sizePart)) {
    throw new Error("Use % ou palavras-chave no tamanho do radial-gradient.");
  } else {
    const keyword = /(closest|farthest)-(side|corner)/.exec(sizePart)?.[0] ?? "farthest-corner";
    const ref = keyword.startsWith("closest") ? near : far;
    if (circle) {
      const side = keyword.startsWith("closest") ? Math.min(ref.x, ref.y) : Math.max(ref.x, ref.y);
      rx = ry = keyword.endsWith("corner") ? Math.hypot(ref.x, ref.y) : side;
    } else {
      // Elipse "corner" mantém a proporção do "side" e passa pelo canto: ×√2.
      const k = keyword.endsWith("corner") ? Math.SQRT2 : 1;
      rx = ref.x * k;
      ry = ref.y * k;
    }
  }
  rx = Math.max(rx, 1e-4);
  ry = Math.max(ry, 1e-4);
  return [
    [1 / (2 * rx), 0, 0.5 - x / (2 * rx)],
    [0, 1 / (2 * ry), 0.5 - y / (2 * ry)],
  ];
}

/** Uma camada "xxx-gradient(...)" → GradientPaint. */
function parseGradient(layer: string): GradientPaint {
  const m = /^(repeating-)?(linear|radial|conic)-gradient\(([\s\S]*)\)$/i.exec(layer.trim());
  if (!m) throw new Error(`Camada não suportada: "${layer.slice(0, 40)}…"`);
  if (m[1]) throw new Error("Gradientes repeating-* não têm equivalente no Figma.");
  const kind = m[2].toLowerCase();
  const parts = splitTopLevel(m[3]);
  // CSS Color 4: "in oklab", "in hsl longer hue"… O Figma sempre interpola em
  // sRGB, então o espaço de cor é descartado (transições podem mudar um pouco).
  parts[0] = parts[0].replace(/\s*\bin\s+[a-z0-9-]+(\s+(shorter|longer|increasing|decreasing)\s+hue)?/i, "").trim();
  if (!parts[0]) parts.shift();
  const first = parts[0].toLowerCase();

  if (kind === "linear") {
    let deg = 180;
    const angle = parseAngle(first);
    // Sintaxe antiga (-webkit-): "top" = começa no topo = "to bottom".
    const legacy = /^(top|bottom|left|right)(\s+(top|bottom|left|right))?$/.test(first)
      ? "to " + first.replace(/top|bottom|left|right/g, (w) => OPPOSITE[w])
      : first;
    const side = SIDES[legacy.replace(/\s+/g, " ")];
    if (angle !== null) deg = angle;
    else if (side !== undefined) deg = side;
    const stops = parseStops(angle !== null || side !== undefined ? parts.slice(1) : parts);
    const rad = (deg * Math.PI) / 180;
    const length = Math.abs(Math.sin(rad)) + Math.abs(Math.cos(rad));
    return { type: "GRADIENT_LINEAR", gradientTransform: angleTransform(deg, length), gradientStops: stops };
  }

  if (kind === "conic") {
    const from = /^from\s+(\S+)/.exec(first);
    const deg = from ? parseAngle(from[1]) ?? 0 : 0;
    const hasConfig = first.startsWith("from") || first.startsWith("at ");
    // ponytail: "at X Y" do conic é ignorado (fica centrado).
    return {
      type: "GRADIENT_ANGULAR",
      gradientTransform: angleTransform(deg),
      gradientStops: parseStops(hasConfig ? parts.slice(1) : parts),
    };
  }

  // Radial: primeiro argumento é configuração (forma, tamanho, posição) ou já um stop.
  const hasConfig = /^(circle|ellipse|closest-|farthest-|at\s|[\d.]+(px|%|em))/.test(first);
  return {
    type: "GRADIENT_RADIAL",
    gradientTransform: radialTransform(hasConfig ? first : ""),
    gradientStops: parseStops(hasConfig ? parts.slice(1) : parts),
  };
}

const toBlendMode = (s: string): BlendMode | undefined =>
  BLEND_MODES.has(s) && s !== "normal" ? (s.toUpperCase().replace("-", "_") as BlendMode) : undefined;

/**
 * Aceita um gradiente solto, `background: ...`, ou um bloco CSS com
 * background-color / background-image / background-blend-mode.
 * Retorna os paints na ordem do Figma (base → topo) e as camadas ignoradas.
 */
export function cssToPaints(raw: string): { paints: Paint[]; skipped: string[] } {
  const input = raw.replace(/\/\*[\s\S]*?\*\//g, ""); // comentários /* */
  const image = declValue(input, "background-image");
  const shorthand = declValue(input, "background");
  const layers = splitTopLevel(image ?? shorthand ?? input.trim().replace(/;$/, "").replace(new RegExp(VENDOR.source, "gi"), ""));
  const blends = splitTopLevel(declValue(input, "background-blend-mode") ?? "normal");

  const paints: Paint[] = [];
  const skipped: string[] = [];
  let baseColor = declValue(input, "background-color");

  layers.forEach((layer, i) => {
    if (/^url\(/i.test(layer)) {
      skipped.push(/feTurbulence/i.test(layer) ? "ruído (SVG)" : "imagem url()");
      return;
    }
    if (/^(repeating-)?(linear|radial|conic)-gradient\(/i.test(layer)) {
      const paint = parseGradient(layer);
      const blendMode = toBlendMode(blends[i % blends.length].toLowerCase());
      paints.push(blendMode ? { ...paint, blendMode } : paint);
      return;
    }
    // No shorthand, a última camada pode trazer a cor de fundo.
    const color = /((?:rgba?|hsla?)\([^)]*\)|#[0-9a-f]{3,8}\b|transparent|black|white)\s*$/i.exec(layer);
    if (i === layers.length - 1 && !image && shorthand && color) {
      baseColor = baseColor ?? color[1];
      return;
    }
    throw new Error(`Camada não suportada: "${layer.slice(0, 40)}…"`);
  });

  if (paints.length === 0 && !baseColor) {
    throw new Error("Cole um linear-gradient(), radial-gradient(), conic-gradient() ou um bloco com background.");
  }

  // CSS lista do topo para a base; o Figma, da base para o topo.
  paints.reverse();
  if (baseColor) {
    const { r, g, b, a } = parseCssColor(baseColor);
    paints.unshift({ type: "SOLID", color: { r, g, b }, opacity: a });
  }
  return { paints, skipped };
}

/** Atalho para um único gradiente (o primeiro encontrado). */
export function cssToGradientPaint(input: string): GradientPaint {
  const gradient = cssToPaints(input).paints.find((p): p is GradientPaint => p.type.startsWith("GRADIENT_"));
  if (!gradient) throw new Error("Nenhum gradiente encontrado.");
  return gradient;
}
