import type { ScanOptions, SpacingEntry } from "../types";
import { getScopeRoots, traverse } from "../utils/traverse";
import { getVariableNameCached } from "../utils/style-name";

type RegisterFn = (
  value: number,
  kind: SpacingEntry["kind"],
  node: SceneNode,
  extra?: Partial<SpacingEntry>,
  variableId?: string
) => void;

// Margens derivadas (v1): em frames SEM Auto Layout, mede a distância entre
// irmãos adjacentes no eixo dominante e dos filhos às bordas do pai.
function deriveMargins(parent: SceneNode & ChildrenMixin, register: RegisterFn): void {
  const children = parent.children.filter(
    (c) => c.visible !== false && c.absoluteBoundingBox !== null
  );
  if (children.length === 0) return;

  const boxes = children.map((c) => ({ node: c, box: c.absoluteBoundingBox! }));
  const parentBox = "absoluteBoundingBox" in parent ? parent.absoluteBoundingBox : null;

  // Eixo dominante: onde os irmãos menos se sobrepõem.
  const byY = [...boxes].sort((a, b) => a.box.y - b.box.y);
  const byX = [...boxes].sort((a, b) => a.box.x - b.box.x);
  let vGaps = 0;
  let hGaps = 0;
  for (let i = 1; i < byY.length; i++) {
    if (byY[i].box.y >= byY[i - 1].box.y + byY[i - 1].box.height) vGaps++;
  }
  for (let i = 1; i < byX.length; i++) {
    if (byX[i].box.x >= byX[i - 1].box.x + byX[i - 1].box.width) hGaps++;
  }

  if (vGaps >= hGaps) {
    for (let i = 1; i < byY.length; i++) {
      const gap = byY[i].box.y - (byY[i - 1].box.y + byY[i - 1].box.height);
      if (gap > 0) register(gap, "margin", byY[i].node, { sides: ["top"] });
    }
    if (parentBox) {
      const first = byY[0];
      const last = byY[byY.length - 1];
      register(first.box.y - parentBox.y, "margin", first.node, { sides: ["top"] });
      register(
        parentBox.y + parentBox.height - (last.box.y + last.box.height),
        "margin",
        last.node,
        { sides: ["bottom"] }
      );
    }
  } else {
    for (let i = 1; i < byX.length; i++) {
      const gap = byX[i].box.x - (byX[i - 1].box.x + byX[i - 1].box.width);
      if (gap > 0) register(gap, "margin", byX[i].node, { sides: ["left"] });
    }
    if (parentBox) {
      const first = byX[0];
      const last = byX[byX.length - 1];
      register(first.box.x - parentBox.x, "margin", first.node, { sides: ["left"] });
      register(
        parentBox.x + parentBox.width - (last.box.x + last.box.width),
        "margin",
        last.node,
        { sides: ["right"] }
      );
    }
  }
}

export async function extractSpacing(options: ScanOptions): Promise<SpacingEntry[]> {
  const map = new Map<string, SpacingEntry>();
  const variableIds = new Map<string, string>(); // key da entrada -> variableId

  const register: RegisterFn = (value, kind, node, extra, variableId) => {
    if (!isFinite(value) || value <= 0) return;
    // Decimais longos (16.000001 vindos de escala) são normalizados.
    const v = +value.toFixed(2);
    // A chave é só tipo + valor: lados/eixos diferentes do mesmo valor são
    // mesclados numa entrada única em vez de linhas repetidas.
    const key = `${kind}-${v}`;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        value: v,
        kind,
        nodeIds: [],
        usageCount: 0,
        boundVariableName: null,
        ...extra,
      };
      map.set(key, entry);
    } else {
      if (extra?.sides) {
        entry.sides = [...new Set([...(entry.sides ?? []), ...extra.sides])];
      }
      if (extra?.axis && entry.axis && entry.axis !== extra.axis) {
        // Eixos divergentes: o badge de eixo deixa de fazer sentido.
        entry.axis = undefined;
      }
    }
    if (!entry.nodeIds.includes(node.id)) entry.nodeIds.push(node.id);
    entry.usageCount++;
    if (variableId) variableIds.set(key, variableId);
  };

  await traverse(
    getScopeRoots(options),
    (node) => {
      if ("layoutMode" in node && node.layoutMode !== "NONE") {
        const bound = node.boundVariables ?? {};
        register(node.paddingTop, "padding", node, { sides: ["top"] }, bound.paddingTop?.id);
        register(node.paddingRight, "padding", node, { sides: ["right"] }, bound.paddingRight?.id);
        register(node.paddingBottom, "padding", node, { sides: ["bottom"] }, bound.paddingBottom?.id);
        register(node.paddingLeft, "padding", node, { sides: ["left"] }, bound.paddingLeft?.id);

        // Em SPACE_BETWEEN o itemSpacing é irrelevante.
        if (node.primaryAxisAlignItems !== "SPACE_BETWEEN") {
          register(
            node.itemSpacing,
            "gap",
            node,
            { axis: node.layoutMode === "HORIZONTAL" ? "horizontal" : "vertical" },
            bound.itemSpacing?.id
          );
        }
        if (node.layoutWrap === "WRAP") {
          register(
            node.counterAxisSpacing ?? 0,
            "gap",
            node,
            { axis: "vertical" },
            bound.counterAxisSpacing?.id
          );
        }
      } else if ("children" in node) {
        deriveMargins(node, register);
      }
    },
    options.visibleOnly
  );

  for (const [key, variableId] of variableIds) {
    const entry = map.get(key);
    if (entry) entry.boundVariableName = await getVariableNameCached(variableId);
  }

  return [...map.values()].sort((a, b) => a.value - b.value);
}
