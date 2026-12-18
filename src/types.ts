// Contrato de dados compartilhado entre o sandbox (code.ts) e a UI (ui.ts).

export interface ScanOptions {
  scope: "page" | "selection";
  visibleOnly: boolean;
}

export type ColorFormat = "hex" | "rgb" | "rgba";

export interface ExportOptions {
  includeColors: boolean;
  includeGradients: boolean;
  includeTypography: boolean;
  includeSpacing: boolean;
  colorFormat: ColorFormat;
  prefix: string;
}

export interface ColorEntry {
  hex: string;
  rgb: string;
  rgba: string;
  opacity: number;
  styleName: string | null;
  sources: Array<"fill" | "stroke" | "text">;
  nodeIds: string[];
  usageCount: number;
}

export interface GradientStop {
  hex: string;
  rgba: string;
  position: number;
}

export interface GradientEntry {
  figmaType: "GRADIENT_LINEAR" | "GRADIENT_RADIAL" | "GRADIENT_ANGULAR" | "GRADIENT_DIAMOND";
  label: "Linear" | "Radial" | "Angular" | "Diamond";
  stops: GradientStop[];
  angleDeg: number | null;
  css: string;
  styleName: string | null;
  sources: Array<"fill" | "stroke">;
  nodeIds: string[];
  usageCount: number;
}

export interface TypographyEntry {
  fontFamily: string;
  fontStyle: string;
  fontWeight: number;
  fontSize: number;
  lineHeight: string;
  letterSpacing: string;
  styleName: string | null;
  nodeIds: string[];
  usageCount: number;
  sampleText: string;
}

export interface SpacingEntry {
  value: number;
  kind: "padding" | "gap" | "margin";
  sides?: Array<"top" | "right" | "bottom" | "left">;
  axis?: "horizontal" | "vertical";
  nodeIds: string[];
  usageCount: number;
  boundVariableName: string | null;
}

export interface Suggestion {
  hex: string;
  target: "AA" | "AAA";
  ratio: number;
  lc: number;
}

export interface ApcaChecks {
  visible15: boolean;
  anyText30: boolean;
  largeText45: boolean;
  bodyText60: boolean;
  perfectBody75: boolean;
  thinText90: boolean;
}

export interface ContrastResult {
  foreground: { hex: string; source: string; nodeId: string | null };
  background: { hex: string; source: string };
  lc: number;
  apca: ApcaChecks;
  ratio: number;
  isLargeText: boolean;
  passes: { aaNormal: boolean; aaLarge: boolean; aaaNormal: boolean; aaaLarge: boolean };
  suggestions: Suggestion[];
  warning: string | null;
}

// Mensagens UI -> sandbox
export type UiMessage =
  | { type: "scan-colors"; options: ScanOptions }
  | { type: "scan-gradients"; options: ScanOptions }
  | { type: "scan-typography"; options: ScanOptions }
  | { type: "scan-spacing"; options: ScanOptions }
  | { type: "check-contrast" }
  | { type: "export-css"; options: ScanOptions; exportOptions: ExportOptions }
  | { type: "inspect-layers"; nodeIds: string[] }
  | { type: "apply-fill"; nodeId: string; hex: string }
  | { type: "resize"; width: number; height: number }
  | { type: "create-gradient-style"; css: string; name: string }
  | { type: "get-theme" }
  | { type: "set-theme"; theme: Theme };

export type Theme = "light" | "dark";

// Mensagens sandbox -> UI
export type PluginMessage =
  | { type: "colors-result"; data: ColorEntry[] }
  | { type: "gradients-result"; data: GradientEntry[] }
  | { type: "typography-result"; data: TypographyEntry[] }
  | { type: "spacing-result"; data: SpacingEntry[] }
  | { type: "contrast-result"; data: ContrastResult }
  | { type: "export-css-result"; css: string }
  | { type: "selection-changed"; count: number }
  | { type: "progress"; phase: string; processed: number }
  | { type: "error"; message: string }
  | { type: "theme"; theme: Theme | null }
  | { type: "inspect-step"; index: number; total: number }
  | { type: "gradient-style-created"; name: string; layers: number; skipped: string[] };
