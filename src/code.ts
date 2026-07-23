import type { PluginMessage, ScanOptions, UiMessage } from "./types";
import { extractColors } from "./extractors/colors";
import { extractGradients } from "./extractors/gradients";
import { extractTypography } from "./extractors/typography";
import { extractSpacing } from "./extractors/spacing";
import { checkContrast } from "./contrast/checker";
import { buildCss } from "./export/css-export";
import { hexToRgb } from "./utils/color-format";

figma.skipInvisibleInstanceChildren = true;

const WINDOW_MIN = { width: 400, height: 480 };
const WINDOW_DEFAULT = { width: 700, height: 760 };

figma.showUI(__html__, WINDOW_DEFAULT);

// Restaura o último tamanho escolhido pelo usuário.
figma.clientStorage
  .getAsync("window-size")
  .then((size) => {
    if (size && typeof size.width === "number" && typeof size.height === "number") {
      figma.ui.resize(
        Math.max(WINDOW_MIN.width, size.width),
        Math.max(WINDOW_MIN.height, size.height)
      );
    }
  })
  .catch(() => {});

const post = (msg: PluginMessage) => figma.ui.postMessage(msg);

// Cache por sessão: a exportação reaproveita varreduras já feitas nas abas.
const cache = {
  key: "",
  colors: null as Awaited<ReturnType<typeof extractColors>> | null,
  gradients: null as Awaited<ReturnType<typeof extractGradients>> | null,
  typography: null as Awaited<ReturnType<typeof extractTypography>> | null,
  spacing: null as Awaited<ReturnType<typeof extractSpacing>> | null,
};

function cacheKey(options: ScanOptions): string {
  const selKey =
    options.scope === "selection"
      ? figma.currentPage.selection.map((n) => n.id).join(",")
      : "page";
  return `${figma.currentPage.id}|${selKey}|${options.visibleOnly}`;
}

function ensureCache(options: ScanOptions): void {
  const key = cacheKey(options);
  if (cache.key !== key) {
    cache.key = key;
    cache.colors = cache.gradients = cache.typography = cache.spacing = null;
  }
}

figma.on("selectionchange", () => {
  post({ type: "selection-changed", count: figma.currentPage.selection.length });
});

figma.ui.onmessage = async (msg: UiMessage) => {
  try {
    switch (msg.type) {
      case "scan-colors": {
        ensureCache(msg.options);
        cache.colors = await extractColors(msg.options);
        post({ type: "colors-result", data: cache.colors });
        break;
      }
      case "scan-gradients": {
        ensureCache(msg.options);
        cache.gradients = await extractGradients(msg.options);
        post({ type: "gradients-result", data: cache.gradients });
        break;
      }
      case "scan-typography": {
        ensureCache(msg.options);
        cache.typography = await extractTypography(msg.options);
        post({ type: "typography-result", data: cache.typography });
        break;
      }
      case "scan-spacing": {
        ensureCache(msg.options);
        cache.spacing = await extractSpacing(msg.options);
        post({ type: "spacing-result", data: cache.spacing });
        break;
      }
      case "check-contrast": {
        const result = checkContrast(figma.currentPage.selection);
        if ("error" in result) post({ type: "error", message: result.error });
        else post({ type: "contrast-result", data: result });
        break;
      }
      case "export-css": {
        ensureCache(msg.options);
        cache.colors = cache.colors ?? (await extractColors(msg.options));
        cache.gradients = cache.gradients ?? (await extractGradients(msg.options));
        cache.typography = cache.typography ?? (await extractTypography(msg.options));
        cache.spacing = cache.spacing ?? (await extractSpacing(msg.options));
        const css = buildCss(
          {
            colors: cache.colors,
            gradients: cache.gradients,
            typography: cache.typography,
            spacing: cache.spacing,
          },
          msg.exportOptions
        );
        post({ type: "export-css-result", css });
        break;
      }
      case "inspect-layers": {
        const nodes = (
          await Promise.all(msg.nodeIds.map((id) => figma.getNodeByIdAsync(id)))
        ).filter((n): n is SceneNode => n !== null && "visible" in n);
        if (nodes.length === 0) {
          post({ type: "error", message: "As camadas não existem mais nesta página." });
          break;
        }
        figma.currentPage.selection = nodes;
        figma.viewport.scrollAndZoomIntoView(nodes);
        break;
      }
      case "resize": {
        const width = Math.max(WINDOW_MIN.width, Math.round(msg.width));
        const height = Math.max(WINDOW_MIN.height, Math.round(msg.height));
        figma.ui.resize(width, height);
        await figma.clientStorage.setAsync("window-size", { width, height });
        break;
      }
      case "apply-fill": {
        const node = await figma.getNodeByIdAsync(msg.nodeId);
        if (!node || !("fills" in node)) {
          post({ type: "error", message: "Não foi possível aplicar a cor nesta camada." });
          break;
        }
        (node as GeometryMixin).fills = [
          { type: "SOLID", color: hexToRgb(msg.hex) },
        ];
        // Reavalia o contraste com a cor aplicada.
        const result = checkContrast(figma.currentPage.selection);
        if (!("error" in result)) post({ type: "contrast-result", data: result });
        break;
      }
    }
  } catch (e) {
    post({ type: "error", message: e instanceof Error ? e.message : String(e) });
  }
};
