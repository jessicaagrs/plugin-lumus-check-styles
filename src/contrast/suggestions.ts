import type { Suggestion } from "../types";
import { contrastRatio } from "./wcag";
import { apcaContrast } from "./apca";
import { hslToRgb, rgbToHsl, rgbToHex } from "../utils/color-format";

// Mantém o matiz/saturação do foreground e busca (busca binária no canal L,
// clareando e escurecendo) a luminosidade mais próxima que atinge o ratio alvo.
function searchLightness(
  h: number,
  s: number,
  startL: number,
  background: RGB,
  target: number,
  direction: 1 | -1
): { rgb: RGB; ratio: number } | null {
  let lo = startL;
  let hi = direction === 1 ? 1 : 0;

  const ratioAt = (l: number) => contrastRatio(hslToRgb(h, s, l), background);
  if (ratioAt(hi) < target) return null;

  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (ratioAt(mid) >= target) hi = mid;
    else lo = mid;
  }
  const rgb = hslToRgb(h, s, hi);
  return { rgb, ratio: contrastRatio(rgb, background) };
}

export function suggestColors(foreground: RGB, background: RGB): Suggestion[] {
  const { h, s, l } = rgbToHsl(foreground);
  const suggestions: Suggestion[] = [];

  for (const target of [
    { ratio: 4.5, label: "AA" as const },
    { ratio: 7.0, label: "AAA" as const },
  ]) {
    if (contrastRatio(foreground, background) >= target.ratio) continue;
    const lighter = searchLightness(h, s, l, background, target.ratio, 1);
    const darker = searchLightness(h, s, l, background, target.ratio, -1);
    // Candidato mais próximo do original (menor deslocamento de L).
    const best = [lighter, darker]
      .filter((c): c is NonNullable<typeof c> => c !== null)
      .sort(
        (a, b) =>
          Math.abs(rgbToHsl(a.rgb).l - l) - Math.abs(rgbToHsl(b.rgb).l - l)
      )[0];
    if (best) {
      suggestions.push({
        hex: rgbToHex(best.rgb),
        target: target.label,
        ratio: +best.ratio.toFixed(2),
        lc: +apcaContrast(best.rgb, background).toFixed(1),
      });
    }
  }
  return suggestions;
}
