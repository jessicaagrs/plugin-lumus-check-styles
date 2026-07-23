// Resolução de nomes de estilos e variáveis com cache por sessão.
// Com documentAccess: "dynamic-page" a API é obrigatoriamente assíncrona.

const styleCache = new Map<string, string | null>();
const variableCache = new Map<string, string | null>();

export async function getStyleNameCached(
  styleId: string | typeof figma.mixed | undefined
): Promise<string | null> {
  if (!styleId || styleId === figma.mixed) return null;
  const id = styleId as string;
  if (styleCache.has(id)) return styleCache.get(id)!;
  let name: string | null = null;
  try {
    const style = await figma.getStyleByIdAsync(id);
    name = style?.name ?? null;
  } catch {
    name = null;
  }
  styleCache.set(id, name);
  return name;
}

export async function getVariableNameCached(variableId: string): Promise<string | null> {
  if (variableCache.has(variableId)) return variableCache.get(variableId)!;
  let name: string | null = null;
  try {
    const variable = await figma.variables.getVariableByIdAsync(variableId);
    name = variable?.name ?? null;
  } catch {
    name = null;
  }
  variableCache.set(variableId, name);
  return name;
}

// Nome exibido para um paint: variável ligada tem prioridade sobre estilo.
export async function resolvePaintName(
  paint: Paint,
  styleId: string | typeof figma.mixed | undefined
): Promise<string | null> {
  const boundColor = (paint as SolidPaint).boundVariables?.color;
  if (boundColor?.id) {
    const varName = await getVariableNameCached(boundColor.id);
    if (varName) return varName;
  }
  return getStyleNameCached(styleId);
}
