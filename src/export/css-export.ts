import type {
  ColorEntry,
  ExportOptions,
  GradientEntry,
  SpacingEntry,
  TypographyEntry,
} from "../types";

// "Primary/500" -> "primary-500"; "Botão/Primário" -> "botao-primario"
function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[\s/]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

// "38.051937103271484px" -> "38px"; valores inteiros passam intactos.
function floorUnits(value: string): string {
  return value.replace(/-?\d+\.\d+/g, (m) => String(Math.floor(parseFloat(m))));
}

// Colisões de nomes ganham sufixo incremental (--color-primary-500-2).
function makeUnique(used: Set<string>, name: string): string {
  if (!used.has(name)) {
    used.add(name);
    return name;
  }
  let i = 2;
  while (used.has(`${name}-${i}`)) i++;
  const unique = `${name}-${i}`;
  used.add(unique);
  return unique;
}

function colorValue(entry: ColorEntry, format: ExportOptions["colorFormat"]): string {
  if (entry.opacity < 1) return entry.rgba;
  switch (format) {
    case "hex":
      return entry.hex;
    case "rgb":
      return entry.rgb;
    case "rgba":
      return entry.rgba;
  }
}

export function buildCss(
  data: {
    colors: ColorEntry[];
    gradients: GradientEntry[];
    typography: TypographyEntry[];
    spacing: SpacingEntry[];
  },
  options: ExportOptions
): string {
  const used = new Set<string>();
  const prefix = options.prefix ? slugify(options.prefix) : "";
  // Contador por categoria para tokens sem estilo quando há prefixo
  // (--estudio-color-1, --estudio-gradient-1, --estudio-spacing-1...).
  const seq: Record<string, number> = {};
  // Com estilo cadastrado o nome do estilo permanece (--preto-900). Sem estilo,
  // usa prefixo + categoria + sequência se houver prefixo; senão o fallback da categoria.
  const tokenName = (category: string, styleName: string | null, fallback: string): string => {
    if (styleName) return slugify(styleName);
    if (prefix) {
      seq[category] = (seq[category] ?? 0) + 1;
      return `${prefix}-${category}-${seq[category]}`;
    }
    return `${category}-${fallback}`;
  };
  const lines: string[] = [];

  const rootLines: string[] = [];

  if (options.includeColors && data.colors.length > 0) {
    // Ordenadas por uso (já vêm assim do extractor).
    for (const c of data.colors) {
      const fallback = c.opacity < 1
        ? `${c.hex.replace("#", "").toLowerCase()}-${Math.round(c.opacity * 100)}`
        : c.hex.replace("#", "").toLowerCase();
      const name = makeUnique(used, `--${tokenName("color", c.styleName, fallback)}`);
      rootLines.push(`  ${name}: ${colorValue(c, options.colorFormat)};`);
    }
  }

  if (options.includeGradients && data.gradients.length > 0) {
    if (rootLines.length > 0) rootLines.push("");
    let i = 1;
    for (const g of data.gradients) {
      const name = makeUnique(used, `--${tokenName("gradient", g.styleName, `${g.label.toLowerCase()}-${i++}`)}`);
      rootLines.push(`  ${name}: ${g.css};`);
    }
  }

  if (options.includeSpacing && data.spacing.length > 0) {
    if (rootLines.length > 0) rootLines.push("");
    const seen = new Set<number>();
    // Ordenado por valor; deduplica valores repetidos entre kinds.
    // Decimais são arredondados para baixo antes da deduplicação.
    for (const s of data.spacing) {
      const value = Math.floor(s.value);
      if (seen.has(value)) continue;
      seen.add(value);
      const name = makeUnique(used, `--${tokenName("spacing", s.boundVariableName, String(value))}`);
      rootLines.push(`  ${name}: ${value}px;`);
    }
  }

  if (rootLines.length > 0) {
    lines.push(":root {");
    lines.push(...rootLines);
    lines.push("}");
    lines.push("");
  }

  if (options.includeTypography && data.typography.length > 0) {
    const sorted = [...data.typography].sort((a, b) => b.fontSize - a.fontSize);
    for (const t of sorted) {
      const fontSize = Math.floor(t.fontSize);
      const fallback = `${slugify(t.fontFamily)}-${fontSize}-${t.fontWeight}`;
      const className = makeUnique(used, `.${tokenName("text", t.styleName, fallback)}`);
      const italic = /italic/i.test(t.fontStyle);
      lines.push(`${className} {`);
      lines.push(`  font-family: '${t.fontFamily}';`);
      lines.push(`  font-size: ${fontSize}px;`);
      lines.push(`  font-weight: ${t.fontWeight};`);
      lines.push(`  font-style: ${italic ? "italic" : "normal"};`);
      lines.push(`  line-height: ${t.lineHeight === "auto" ? "normal" : floorUnits(t.lineHeight)};`);
      if (t.letterSpacing !== "0") lines.push(`  letter-spacing: ${floorUnits(t.letterSpacing)};`);
      lines.push("}");
      lines.push("");
    }
  }

  return lines.join("\n").trimEnd() + "\n";
}
