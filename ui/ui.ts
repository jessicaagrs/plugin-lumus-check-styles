import type {
  ColorEntry,
  ColorFormat,
  ContrastResult,
  GradientEntry,
  PluginMessage,
  ScanOptions,
  SpacingEntry,
  Theme,
  TypographyEntry,
  UiMessage,
} from "../src/types";

// ── infra ────────────────────────────────────────────────────────────────

const $ = <T extends HTMLElement = HTMLElement>(sel: string): T =>
  document.querySelector(sel) as T;

const send = (msg: UiMessage) => parent.postMessage({ pluginMessage: msg }, "*");

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

let toastTimer: number | undefined;
function showToast(text: string, isError = false): void {
  const toast = $("#toast");
  toast.textContent = text;
  toast.className = `toast show${isError ? " error" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("show"), 1800);
}

export function copyToClipboard(text: string): boolean {
  // navigator.clipboard costuma falhar por permissão dentro do iframe do
  // Figma; o fallback com execCommand segue sendo a via confiável.
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(textarea);
  return ok;
}

function copy(text: string): void {
  const fallback = () => {
    const ok = copyToClipboard(text);
    showToast(ok ? "Copiado!" : "Falha ao copiar", !ok);
  };
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast("Copiado!"), fallback);
  } else {
    fallback();
  }
}

function downloadCss(css: string, filename = "page-styles.css"): void {
  const blob = new Blob([css], { type: "text/css" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function scanOptions(): ScanOptions {
  return {
    scope: ($("#opt-selection") as HTMLInputElement).checked ? "selection" : "page",
    visibleOnly: ($("#opt-visible") as HTMLInputElement).checked,
  };
}

function setLoading(bodyId: string): void {
  $(`#${bodyId}`).innerHTML = `<div class="loading">Escaneando…</div>`;
}

// ── estado ───────────────────────────────────────────────────────────────

let colorsData: ColorEntry[] | null = null;
let colorFormat: ColorFormat = "hex";
let exportFormat: ColorFormat = "hex";
let lastCss = "";

// ── tabs ─────────────────────────────────────────────────────────────────

$("#tabs").addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(".tab");
  if (!btn) return;
  document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
  document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
  btn.classList.add("active");
  $(`[data-panel="${btn.dataset.tab}"]`).classList.add("active");
});

// ── tema claro/escuro ───────────────────────────────────────────────────

function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document
    .querySelectorAll<HTMLButtonElement>("#theme-toggle .seg-btn")
    .forEach((b) => b.classList.toggle("active", b.dataset.themeValue === theme));
}

// Sem preferência salva, segue o tema do Figma (classe injetada por themeColors).
applyTheme(document.documentElement.classList.contains("figma-dark") ? "dark" : "light");
send({ type: "get-theme" });

$("#theme-toggle").addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(".seg-btn");
  if (!btn) return;
  const theme = btn.dataset.themeValue as Theme;
  applyTheme(theme);
  send({ type: "set-theme", theme });
});

// ── segmented controls ───────────────────────────────────────────────────

function bindSeg(containerId: string, onChange: (format: ColorFormat) => void): void {
  $(`#${containerId}`).addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(".seg-btn");
    if (!btn) return;
    $(`#${containerId}`).querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    onChange(btn.dataset.format as ColorFormat);
  });
}

bindSeg("color-format", (f) => {
  colorFormat = f;
  if (colorsData) renderColors(colorsData);
});
bindSeg("export-format", (f) => (exportFormat = f));

// ── scan buttons ─────────────────────────────────────────────────────────

$("#scan-colors").addEventListener("click", () => {
  setLoading("colors-body");
  send({ type: "scan-colors", options: scanOptions() });
});
$("#scan-gradients").addEventListener("click", () => {
  setLoading("gradients-body");
  send({ type: "scan-gradients", options: scanOptions() });
});
$("#scan-typography").addEventListener("click", () => {
  setLoading("typography-body");
  send({ type: "scan-typography", options: scanOptions() });
});
$("#scan-spacing").addEventListener("click", () => {
  setLoading("spacing-body");
  send({ type: "scan-spacing", options: scanOptions() });
});
$("#check-contrast").addEventListener("click", () => {
  setLoading("contrast-body");
  send({ type: "check-contrast" });
});
$("#generate-css").addEventListener("click", () => {
  send({
    type: "export-css",
    options: scanOptions(),
    exportOptions: {
      includeColors: ($("#exp-colors") as HTMLInputElement).checked,
      includeGradients: ($("#exp-gradients") as HTMLInputElement).checked,
      includeTypography: ($("#exp-typography") as HTMLInputElement).checked,
      includeSpacing: ($("#exp-spacing") as HTMLInputElement).checked,
      colorFormat: exportFormat,
      prefix: ($("#exp-prefix") as HTMLInputElement).value.trim(),
    },
  });
});
// CSS → style de gradiente no Figma
const cssForm = $<HTMLFormElement>("#css-style-form");
const cssInput = $<HTMLTextAreaElement>("#css-style-input");

function openCssForm(css = ""): void {
  cssForm.classList.remove("hidden");
  if (css) cssInput.value = css;
  cssInput.focus();
}

$("#toggle-css-style").addEventListener("click", () => {
  if (cssForm.classList.contains("hidden")) openCssForm();
  else cssForm.classList.add("hidden");
});
cssForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const css = cssInput.value.trim();
  if (!css) {
    showToast("Cole um gradiente CSS", true);
    return;
  }
  send({ type: "create-gradient-style", css, name: $<HTMLInputElement>("#css-style-name").value });
});

$("#copy-css").addEventListener("click", () => copy(lastCss));
$("#download-css").addEventListener("click", () => downloadCss(lastCss));

// Delegação: botões de inspecionar / copiar / aplicar gerados dinamicamente.
document.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-action]");
  if (!el) return;
  const action = el.dataset.action;
  if (action === "inspect") {
    const nodeIds = JSON.parse(el.dataset.nodeIds ?? "[]") as string[];
    send({ type: "inspect-layers", nodeIds });
  } else if (action === "copy") {
    copy(el.dataset.copy ?? "");
  } else if (action === "css-to-style") {
    openCssForm(el.dataset.css ?? "");
  } else if (action === "apply-fill") {
    send({ type: "apply-fill", nodeId: el.dataset.nodeId ?? "", hex: el.dataset.hex ?? "" });
    showToast("Cor aplicada!");
  }
});

// ── renderers ────────────────────────────────────────────────────────────

const inspectBtn = (nodeIds: string[]) =>
  `<button class="btn btn-icon" data-action="inspect" data-node-ids='${escapeHtml(
    JSON.stringify(nodeIds)
  )}' title="Selecionar no canvas (clique de novo para a próxima camada)">◎</button>`;

const sourceLabel: Record<string, string> = {
  fill: "fill",
  stroke: "borda",
  text: "texto",
};

function emptyState(bodyId: string, text: string): void {
  $(`#${bodyId}`).innerHTML = `<div class="empty">${text}</div>`;
}

function renderColors(data: ColorEntry[]): void {
  colorsData = data;
  if (data.length === 0) {
    emptyState("colors-body", "Nenhuma cor sólida encontrada nesta página.");
    return;
  }
  $("#colors-body").innerHTML = data
    .map((c) => {
      const value = colorFormat === "hex" ? c.hex : colorFormat === "rgb" ? c.rgb : c.rgba;
      const style = c.styleName
        ? `<span class="badge" title="${escapeHtml(c.styleName)}">${escapeHtml(c.styleName)}</span>`
        : "";
      const sources = c.sources
        .map((s) => `<span class="badge dim">${sourceLabel[s]}</span>`)
        .join("");
      const opacity = c.opacity < 1 ? `<span class="badge dim">${Math.round(c.opacity * 100)}%</span>` : "";
      return `<div class="card"><div class="card-row">
        <div class="swatch" style="--sw:${c.rgba}" data-action="copy" data-copy="${escapeHtml(value)}" title="Copiar"></div>
        <div class="card-main">
          <div class="value" data-action="copy" data-copy="${escapeHtml(value)}">${escapeHtml(value)}</div>
          <div class="meta">${style}${sources}${opacity}<span class="count">${c.usageCount} uso${c.usageCount > 1 ? "s" : ""}</span></div>
        </div>
        <div class="card-actions">${inspectBtn(c.nodeIds)}</div>
      </div></div>`;
    })
    .join("");
}

function renderGradients(data: GradientEntry[]): void {
  if (data.length === 0) {
    emptyState("gradients-body", "Nenhum gradiente encontrado nesta página.");
    return;
  }
  $("#gradients-body").innerHTML = data
    .map((g) => {
      const style = g.styleName
        ? `<span class="badge" title="${escapeHtml(g.styleName)}">${escapeHtml(g.styleName)}</span>`
        : "";
      const diamond =
        g.figmaType === "GRADIENT_DIAMOND"
          ? `<span class="badge warn" title="Diamond não tem equivalente CSS exato">aproximado</span>`
          : "";
      const angle = g.angleDeg !== null ? `<span class="badge dim">${g.angleDeg}°</span>` : "";
      const stops = g.stops
        .map((s) => `<span class="badge dim">${s.hex} ${s.position}%</span>`)
        .join("");
      return `<div class="card">
        <div class="grad-preview" style="background:${g.css}" data-action="copy" data-copy="background: ${escapeHtml(g.css)};" title="Copiar CSS"></div>
        <div class="card-row">
          <div class="card-main">
            <div class="meta"><span class="badge dim">${g.label}</span>${angle}${style}${diamond}<span class="count">${g.usageCount} uso${g.usageCount > 1 ? "s" : ""}</span></div>
            <div class="meta">${stops}</div>
          </div>
          <div class="card-actions">
            <button class="btn btn-icon" data-action="copy" data-copy="background: ${escapeHtml(g.css)};" title="Copiar CSS">⧉</button>
            ${
              g.figmaType === "GRADIENT_DIAMOND"
                ? ""
                : `<button class="btn btn-icon" data-action="css-to-style" data-css="${escapeHtml(g.css)}" title="Criar style no Figma com este gradiente">＋</button>`
            }
            ${inspectBtn(g.nodeIds)}
          </div>
        </div>
      </div>`;
    })
    .join("");
}

function typographyClipboard(t: TypographyEntry): string {
  const italic = /italic/i.test(t.fontStyle);
  const lines = [
    `font-family: '${t.fontFamily}';`,
    `font-size: ${t.fontSize}px;`,
    `font-weight: ${t.fontWeight};`,
    `font-style: ${italic ? "italic" : "normal"};`,
    `line-height: ${t.lineHeight === "auto" ? "normal" : t.lineHeight};`,
  ];
  if (t.letterSpacing !== "0") lines.push(`letter-spacing: ${t.letterSpacing};`);
  return lines.join("\n");
}

function renderTypography(data: TypographyEntry[]): void {
  if (data.length === 0) {
    emptyState("typography-body", "Nenhum texto encontrado nesta página.");
    return;
  }
  const byFamily = new Map<string, TypographyEntry[]>();
  for (const t of data) {
    const list = byFamily.get(t.fontFamily) ?? [];
    list.push(t);
    byFamily.set(t.fontFamily, list);
  }
  let html = "";
  for (const [family, entries] of byFamily) {
    html += `<div class="type-family-header">${escapeHtml(family)}</div>`;
    html += entries
      .map((t) => {
        const css = typographyClipboard(t);
        const style = t.styleName
          ? `<span class="badge" title="${escapeHtml(t.styleName)}">${escapeHtml(t.styleName)}</span>`
          : "";
        const italic = /italic/i.test(t.fontStyle) ? "italic" : "normal";
        return `<div class="card">
          <div class="type-sample" style="font-family:'${escapeHtml(t.fontFamily)}',sans-serif;font-size:${Math.min(
            t.fontSize,
            22
          )}px;font-weight:${t.fontWeight};font-style:${italic}" data-action="copy" data-copy="${escapeHtml(css)}" title="Copiar CSS">${escapeHtml(t.sampleText || "Aa Bb Cc")}</div>
          <div class="card-row">
            <div class="card-main">
              <div class="type-specs">${escapeHtml(t.fontStyle)} · ${t.fontSize}px · lh ${t.lineHeight} · ls ${t.letterSpacing}</div>
              <div class="meta">${style}<span class="count">${t.usageCount} uso${t.usageCount > 1 ? "s" : ""}</span></div>
            </div>
            <div class="card-actions">
              <button class="btn btn-icon" data-action="copy" data-copy="${escapeHtml(css)}" title="Copiar CSS">⧉</button>
              ${inspectBtn(t.nodeIds)}
            </div>
          </div>
        </div>`;
      })
      .join("");
  }
  $("#typography-body").innerHTML = html;
}

function renderSpacing(data: SpacingEntry[]): void {
  if (data.length === 0) {
    emptyState("spacing-body", "Nenhum espaçamento encontrado nesta página.");
    return;
  }
  const groups: Array<{ kind: SpacingEntry["kind"]; title: string; cssProp: string }> = [
    { kind: "padding", title: "Paddings", cssProp: "padding" },
    { kind: "gap", title: "Gaps", cssProp: "gap" },
    { kind: "margin", title: "Margens (derivadas)", cssProp: "margin" },
  ];
  const max = Math.max(...data.map((s) => s.value), 1);
  let html = "";
  for (const group of groups) {
    const entries = data.filter((s) => s.kind === group.kind);
    if (entries.length === 0) continue;
    const groupCss = [...new Set(entries.map((s) => s.value))]
      .sort((a, b) => a - b)
      .map((v) => `${group.cssProp}: ${v}px;`)
      .join("\n");
    html += `<div class="spacing-group-header">${group.title}
      <button class="btn btn-icon" data-action="copy" data-copy="${escapeHtml(groupCss)}" title="Copiar grupo">⧉ grupo</button>
    </div>`;
    html += entries
      .map((s) => {
        const pct = Math.max((s.value / max) * 100, 2);
        const variable = s.boundVariableName
          ? `<span class="badge" title="${escapeHtml(s.boundVariableName)}">${escapeHtml(s.boundVariableName)}</span>`
          : "";
        const detail =
          s.kind === "gap"
            ? s.axis
              ? `<span class="badge dim">${s.axis}</span>`
              : ""
            : s.sides?.length
              ? `<span class="badge dim">${s.sides.join(", ")}</span>`
              : "";
        return `<div class="spacing-row">
          <span class="spacing-value" data-action="copy" data-copy="${group.cssProp}: ${s.value}px;" title="Copiar">${s.value}px</span>
          <div class="spacing-bar-wrap"><div class="spacing-bar" style="width:${pct}%"></div></div>
          ${detail}${variable}
          <span class="count">×${s.usageCount}</span>
          ${inspectBtn(s.nodeIds)}
        </div>`;
      })
      .join("");
  }
  $("#spacing-body").innerHTML = html;
}

const APCA_LEVELS: Array<{ key: keyof ContrastResult["apca"]; label: string; min: number }> = [
  { key: "visible15", label: "Mínimo para ser visível (15)", min: 15 },
  { key: "anyText30", label: "Mínimo para qualquer texto ou ícone (30)", min: 30 },
  { key: "largeText45", label: "Mínimo para texto grande (45)", min: 45 },
  { key: "bodyText60", label: "Mínimo para texto de corpo (60)", min: 60 },
  { key: "perfectBody75", label: "Ideal para texto de corpo (75)", min: 75 },
  { key: "thinText90", label: "Mínimo para texto muito fino (90)", min: 90 },
];

function renderContrast(r: ContrastResult): void {
  const fg = r.foreground.hex;
  const bg = r.background.hex;

  const apcaItems = APCA_LEVELS.map((level) => {
    const pass = r.apca[level.key];
    return `<div class="apca-item">
      <span class="apca-dot" style="background:${fg};opacity:${0.35 + (level.min / 90) * 0.65}"></span>
      <span class="apca-name">${level.label}</span>
      <span class="apca-check ${pass ? "pass" : "fail"}">${pass ? "✓" : "✕"}</span>
    </div>`;
  }).join("");

  const wcagBadge = (pass: boolean, label: string) =>
    `<span class="wcag-badge ${pass ? "pass" : "fail"}">${pass ? "✓" : "✕"} ${label}</span>`;

  const suggestions =
    r.suggestions.length > 0
      ? `<div class="suggestion-title">Sugestões para o foreground</div>` +
        r.suggestions
          .map((s) => {
            const apply = r.foreground.nodeId
              ? `<button class="btn btn-icon" data-action="apply-fill" data-node-id="${r.foreground.nodeId}" data-hex="${s.hex}" title="Aplicar na camada">Aplicar</button>`
              : "";
            return `<div class="card"><div class="card-row">
              <div class="swatch" style="--sw:${s.hex}" data-action="copy" data-copy="${s.hex}" title="Copiar"></div>
              <div class="card-main">
                <div class="value" data-action="copy" data-copy="${s.hex}">${s.hex}</div>
                <div class="meta">
                  <span class="badge">${s.target}</span>
                  <span class="badge dim">${s.ratio}:1</span>
                  <span class="badge dim">Lc ${s.lc}</span>
                </div>
              </div>
              <div class="card-actions">
                <button class="btn btn-icon" data-action="copy" data-copy="${s.hex}" title="Copiar">⧉</button>
                ${apply}
              </div>
            </div></div>`;
          })
          .join("")
      : "";

  const warning = r.warning ? `<div class="warning-box">${escapeHtml(r.warning)}</div>` : "";

  $("#contrast-body").innerHTML = `
    ${warning}
    <div class="contrast-hero" style="background:${bg};color:${fg}">
      <h2>Contrast: ${Math.abs(r.lc)}</h2>
      <p>Este é o preview do contraste verificado. O score usa o algoritmo APCA (Lc).</p>
      <div class="hero-note">☰ Preview do contraste real</div>
    </div>
    <div class="contrast-swatches">
      <div class="c-swatch" style="background:${bg};color:${fg}" data-action="copy" data-copy="${bg}" title="Copiar">
        <span class="c-label">Background</span>
        <span class="c-hex">${bg}</span>
        <span class="c-src">${escapeHtml(r.background.source)}</span>
      </div>
      <div class="c-swatch" style="background:${fg};color:${bg}" data-action="copy" data-copy="${fg}" title="Copiar">
        <span class="c-label">Foreground</span>
        <span class="c-hex">${fg}</span>
        <span class="c-src">${escapeHtml(r.foreground.source)}</span>
      </div>
    </div>
    <div class="apca-list">${apcaItems}</div>
    <div class="wcag-box">
      <div class="wcag-title">WCAG 2.x</div>
      <div class="wcag-ratio">${r.ratio}:1 <span class="count">${r.isLargeText ? "texto grande" : "texto normal"}</span></div>
      <div class="wcag-badges">
        ${wcagBadge(r.passes.aaNormal, "AA normal")}
        ${wcagBadge(r.passes.aaLarge, "AA grande")}
        ${wcagBadge(r.passes.aaaNormal, "AAA normal")}
        ${wcagBadge(r.passes.aaaLarge, "AAA grande")}
      </div>
    </div>
    ${suggestions}
  `;
}

// ── mensagens do sandbox ─────────────────────────────────────────────────

window.onmessage = (event: MessageEvent) => {
  const msg = event.data.pluginMessage as PluginMessage | undefined;
  if (!msg) return;

  switch (msg.type) {
    case "colors-result":
      renderColors(msg.data);
      break;
    case "gradients-result":
      renderGradients(msg.data);
      break;
    case "typography-result":
      renderTypography(msg.data);
      break;
    case "spacing-result":
      renderSpacing(msg.data);
      break;
    case "contrast-result":
      renderContrast(msg.data);
      break;
    case "export-css-result":
      lastCss = msg.css;
      $("#export-result").classList.remove("hidden");
      $("#css-preview").textContent = msg.css;
      break;
    case "selection-changed": {
      $("#selection-hint").textContent =
        msg.count === 1 ? "1 camada selecionada" : `${msg.count} camadas selecionadas`;
      break;
    }
    case "inspect-step":
      if (msg.total > 1) showToast(`Camada ${msg.index + 1} de ${msg.total} · clique de novo para a próxima`);
      break;
    case "gradient-style-created":
      showToast(
        `Style "${msg.name}" criado (${msg.layers} camada${msg.layers > 1 ? "s" : ""})` +
          (msg.skipped.length ? ` · ignorado: ${msg.skipped.join(", ")}` : "")
      );
      cssForm.classList.add("hidden");
      break;
    case "theme":
      if (msg.theme) applyTheme(msg.theme);
      break;
    case "progress":
      break;
    case "error": {
      showToast(msg.message, true);
      const contrastBody = $("#contrast-body");
      if (contrastBody.querySelector(".loading")) {
        contrastBody.innerHTML = `<div class="empty">${escapeHtml(msg.message)}</div>`;
      }
      break;
    }
  }
};

// ── tooltip ──────────────────────────────────────────────────────────────
// Troca o tooltip nativo (lento, sem estilo) por um próprio: move o `title`
// para `data-tip` no primeiro hover, então vale também para itens gerados.

const tooltip = $("#tooltip");
let tipTimer: number | undefined;

function showTip(el: HTMLElement): void {
  if (el.title) {
    el.dataset.tip = el.title;
    el.removeAttribute("title");
  }
  const text = el.dataset.tip;
  if (!text) return;
  clearTimeout(tipTimer);
  tipTimer = window.setTimeout(() => {
    tooltip.textContent = text;
    tooltip.style.left = "0px"; // mede sem a largura espremida pela posição anterior
    tooltip.classList.add("show");
    const r = el.getBoundingClientRect();
    const t = tooltip.getBoundingClientRect();
    const left = Math.min(Math.max(r.left + r.width / 2 - t.width / 2, 6), window.innerWidth - t.width - 6);
    const below = r.top - t.height - 8 < 6;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${below ? r.bottom + 8 : r.top - t.height - 8}px`;
  }, 350);
}

function hideTip(): void {
  clearTimeout(tipTimer);
  tooltip.classList.remove("show");
}

const tipTarget = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>("[title], [data-tip]");
document.addEventListener("mouseover", (e) => {
  const el = tipTarget(e);
  if (el) showTip(el);
  else hideTip();
});
document.addEventListener("focusin", (e) => {
  const el = tipTarget(e);
  if (el) showTip(el);
});
document.addEventListener("focusout", hideTip);
document.addEventListener("mousedown", hideTip);
document.addEventListener("scroll", hideTip, true);

// ── redimensionamento da janela ──────────────────────────────────────────

const resizeHandle = $("#resize-handle");
resizeHandle.addEventListener("pointerdown", (e: PointerEvent) => {
  e.preventDefault();
  resizeHandle.setPointerCapture(e.pointerId);

  const onMove = (ev: PointerEvent) => {
    send({
      type: "resize",
      width: Math.floor(ev.clientX + 6),
      height: Math.floor(ev.clientY + 6),
    });
  };
  const onUp = () => {
    resizeHandle.removeEventListener("pointermove", onMove);
    resizeHandle.removeEventListener("pointerup", onUp);
  };
  resizeHandle.addEventListener("pointermove", onMove);
  resizeHandle.addEventListener("pointerup", onUp);
});
