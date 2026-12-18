import type { ScanOptions, TypographyEntry } from "../types";
import { getScopeRoots, traverse } from "../utils/traverse";
import { getStyleNameCached } from "../utils/style-name";

const formatLineHeight = (lh: LineHeight): string =>
  lh.unit === "AUTO" ? "auto" : lh.unit === "PIXELS" ? `${+lh.value.toFixed(2)}px` : `${+lh.value.toFixed(2)}%`;

const formatLetterSpacing = (ls: LetterSpacing): string =>
  ls.value === 0 ? "0" : ls.unit === "PIXELS" ? `${+ls.value.toFixed(2)}px` : `${+ls.value.toFixed(2)}%`;

export async function extractTypography(options: ScanOptions): Promise<TypographyEntry[]> {
  const textNodes: TextNode[] = [];
  await traverse(
    getScopeRoots(options),
    (node) => {
      if (node.type === "TEXT") textNodes.push(node);
    },
    options.visibleOnly
  );

  const map = new Map<string, TypographyEntry>();

  for (const node of textNodes) {
    // Segmentos nunca retornam figma.mixed: cobrem textos com estilos mistos.
    const segments = node.getStyledTextSegments([
      "fontName",
      "fontSize",
      "fontWeight",
      "lineHeight",
      "letterSpacing",
      "textStyleId",
    ]);

    for (const seg of segments) {
      const lineHeight = formatLineHeight(seg.lineHeight);
      const letterSpacing = formatLetterSpacing(seg.letterSpacing);
      const styleName = await getStyleNameCached(seg.textStyleId);
      // A chave ignora o nome do estilo: o mesmo conjunto de propriedades com
      // e sem estilo vinculado é uma entrada só.
      const key = [
        seg.fontName.family,
        seg.fontName.style,
        seg.fontSize,
        lineHeight,
        letterSpacing,
      ].join("|");

      let entry = map.get(key);
      if (!entry) {
        entry = {
          fontFamily: seg.fontName.family,
          fontStyle: seg.fontName.style,
          fontWeight: seg.fontWeight,
          fontSize: Math.round(seg.fontSize * 100) / 100,
          lineHeight,
          letterSpacing,
          styleName,
          nodeIds: [],
          usageCount: 0,
          sampleText: seg.characters.trim().slice(0, 40) || node.characters.trim().slice(0, 40),
        };
        map.set(key, entry);
      }
      if (!entry.styleName && styleName) entry.styleName = styleName;
      if (!entry.nodeIds.includes(node.id)) entry.nodeIds.push(node.id);
      entry.usageCount++;
    }
  }

  return [...map.values()].sort(
    (a, b) => a.fontFamily.localeCompare(b.fontFamily) || b.fontSize - a.fontSize
  );
}
