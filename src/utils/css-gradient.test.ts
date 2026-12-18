// Rodar: npm test
import { cssToGradientPaint, cssToPaints, parseCssColor } from "./css-gradient";
import { gradientAngleDeg, gradientToCss } from "../extractors/gradients";

function eq(actual: unknown, expected: unknown, label: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}: esperado ${e}, veio ${a}`);
}
const round = (n: number) => Math.round(n * 1000) / 1000;
const matrix = (css: string) =>
  cssToGradientPaint(css).gradientTransform.map((row) => row.map(round));

// Direção padrão do Figma (topo → base).
eq(matrix("linear-gradient(#000, #fff)"), [[0, 1, 0], [-1, 0, 1]], "padrão 180deg");
eq(matrix("linear-gradient(to right, #000, #fff)"), [[1, 0, 0], [0, 1, 0]], "to right = identidade");

// Ida e volta com o extrator.
for (const deg of [0, 45, 90, 135, 180, 270, 331]) {
  const paint = cssToGradientPaint(`linear-gradient(${deg}deg, #f00 0%, #fff 100%)`);
  eq(gradientAngleDeg(paint.gradientTransform), deg, `ângulo ${deg}`);
}
eq(gradientAngleDeg(cssToGradientPaint("conic-gradient(from 30deg, #000, #fff)").gradientTransform), 30, "conic from");

// Stops: posições ausentes, double position, alfa.
eq(
  cssToGradientPaint("linear-gradient(90deg, #000, #f00, #0f0 80%, #00f)").gradientStops.map((s) => round(s.position)),
  [0, 0.4, 0.8, 1],
  "interpolação"
);
eq(cssToGradientPaint("linear-gradient(#000 10% 20%, #fff)").gradientStops.length, 3, "double position");
eq(parseCssColor("rgba(255, 0, 0, 0.5)"), { r: 1, g: 0, b: 0, a: 0.5 }, "rgba");
eq(parseCssColor("rgb(0 0 255 / 50%)"), { r: 0, g: 0, b: 1, a: 0.5 }, "rgb espaço");
eq(parseCssColor("#0f08").a, 0.5333333333333333, "hex 4");
eq(cssToGradientPaint("radial-gradient(circle at center, #000, transparent)").type, "GRADIENT_RADIAL", "radial");
eq(cssToGradientPaint("background: linear-gradient(0, #000, #fff);").gradientStops.length, 2, "prefixo background:");

// Espaço de interpolação (CSS Color 4) é ignorado.
const oklab = cssToGradientPaint(
  "linear-gradient(135deg in oklab, #FFF4E8 12.5%, #FBC9AC 37.5%, #E79BA7 62.5%, #8E5A74 87.5%)"
);
eq(gradientAngleDeg(oklab.gradientTransform), 135, "in oklab: ângulo");
eq(oklab.gradientStops.map((s) => s.position), [0.125, 0.375, 0.625, 0.875], "in oklab: stops");
eq(cssToGradientPaint("linear-gradient(in hsl longer hue, #000, #fff)").gradientStops.length, 2, "só in hsl");
eq(cssToGradientPaint("conic-gradient(from 90deg in oklch, #000, #fff)").type, "GRADIENT_ANGULAR", "conic in oklch");

// Bloco com várias camadas, cor de fundo, blend mode e ruído SVG.
const mesh = cssToPaints(`#sel {
  background-color: hsla(79, 98%, 66%, 1);
  background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 1799 1799' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E"), radial-gradient(circle at 94% 95%, hsla(170, 88%, 68%, 1) 3%, transparent 76%), radial-gradient(circle at 15% 44%, hsla(4, 74%, 80%, 1) 15%, transparent 81%);
  background-blend-mode: overlay, multiply, normal;
}`);
eq(mesh.paints.map((p) => p.type), ["SOLID", "GRADIENT_RADIAL", "GRADIENT_RADIAL"], "mesh: ordem base → topo");
eq(mesh.skipped, ["ruído (SVG)"], "mesh: ruído ignorado");
eq((mesh.paints[2] as GradientPaint).blendMode, "MULTIPLY", "mesh: blend da 1ª radial (topo)");
eq((mesh.paints[1] as GradientPaint).blendMode, undefined, "mesh: normal sem blend");
// circle at 94% 95%, farthest-corner: r = hypot(.94, .95); centro → 0.5 no espaço do gradiente.
const top = mesh.paints[2] as GradientPaint;
const r = Math.hypot(0.94, 0.95);
eq(top.gradientTransform.map((row) => row.map(round)), [[round(1 / (2 * r)), 0, round(0.5 - 0.94 / (2 * r))], [0, round(1 / (2 * r)), round(0.5 - 0.95 / (2 * r))]], "mesh: posição/raio");
// transparent herda o RGB do vizinho (sem escurecer).
eq(round(top.gradientStops[1].color.a), 0, "transparent: alfa 0");
eq(round(top.gradientStops[1].color.r), round(top.gradientStops[0].color.r), "transparent: RGB do vizinho");
eq(cssToPaints("background: linear-gradient(#000, #fff), #ff0000;").paints[0].type, "SOLID", "shorthand com cor");

// Várias declarações (fallbacks): vale a última sem prefixo; comentários ignorados.
const fallback = cssToPaints(`background: #FF5F6D;  /* fallback for old browsers */
background: -webkit-linear-gradient(to right, #FFC371, #FF5F6D);  /* Chrome 10-25, Safari 5.1-6 */
background: linear-gradient(to right, #FFC371, #FF5F6D); /* W3C, IE 10+/ Edge, Firefox 16+ */`);
eq(fallback.paints.map((p) => p.type), ["GRADIENT_LINEAR"], "fallbacks: só o gradiente padrão");
eq(gradientAngleDeg((fallback.paints[0] as GradientPaint).gradientTransform), 90, "fallbacks: to right");
eq(gradientAngleDeg(cssToGradientPaint("background: -webkit-linear-gradient(top, #000, #fff);").gradientTransform), 180, "sintaxe antiga top");
eq(cssToPaints("-webkit-linear-gradient(90deg, #000, #fff)").paints.length, 1, "prefixo solto");

// Posições "0px" (geradores de mesh) contam como 0%.
const mesh2 = cssToPaints(`background-color:#99a7ff;
background-image:
radial-gradient(at 29% 16%, hsla(278,90%,61%,1) 0px, transparent 50%),
radial-gradient(at 28% 2%, hsla(251,74%,67%,1) 0px, transparent 50%);`);
eq(mesh2.paints.map((p) => p.type), ["SOLID", "GRADIENT_RADIAL", "GRADIENT_RADIAL"], "mesh 0px");
eq((mesh2.paints[1] as GradientPaint).gradientStops[0].position, 0, "0px = 0%");

// Ida e volta completa: CSS gerado pelo plugin volta ao mesmo paint.
const css = "linear-gradient(135deg, rgba(54, 75, 65, 1) 0%, rgba(38, 125, 84, 1) 100%)";
eq(gradientToCss(cssToGradientPaint(css)), css, "round-trip");

for (const bad of ["#zzz", "linear-gradient(#000 10px, #fff)", "repeating-linear-gradient(#000, #fff)", "nada"]) {
  let threw = false;
  try {
    bad.startsWith("#") ? parseCssColor(bad) : cssToGradientPaint(bad);
  } catch {
    threw = true;
  }
  eq(threw, true, `erro para "${bad}"`);
}

console.log("css-gradient: ok");
