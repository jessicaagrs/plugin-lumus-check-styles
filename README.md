# Lumus — Used Styles Inspector

Plugin do Figma que ilumina todos os estilos realmente usados no seu design: cores, gradientes, tipografia, espaçamento, contraste (APCA + WCAG) e exportação para CSS.

---

## Tagline (EN)

See every color, font and spacing your design actually uses — and export it all as CSS.

## Tagline (pt-BR)

Veja todas as cores, fontes e espaçamentos que seu design realmente usa — e exporte tudo como CSS.

---

## Description (EN)

**Lumus** scans your current page (or just your selection) and reveals every style your design *actually* uses — not just the ones saved in your library. Perfect for design audits, handoff, and cleaning up inconsistencies before they ship.

**🎨 Colors**
Every solid color in use, with usage counts, where it appears (fill, text, border), matching style names when they exist, and one-click switching between HEX, RGB and RGBA.

**🌈 Gradients**
All gradients with live previews, type and angle, full color stops — ready to copy.

**✨ CSS → Figma gradient style**
Paste any CSS gradient and turn it into a local paint style in one click — or create a style straight from any gradient found on the page. Supports `linear-gradient`, `radial-gradient` (with position and size) and `conic-gradient`, multi-layer mesh gradients (`background-color` + stacked radials + `background-blend-mode`), HEX/RGB/HSL colors, `transparent`, `in oklab` and full CSS blocks copied from DevTools or gradient generators.

**🔤 Typography**
Every font, weight, size, line-height and letter-spacing combination in use, grouped by family, with real text samples. Spot that rogue 36.79px heading instantly.

**📏 Spacing**
Paddings and gaps visualized as bars with usage counts and sides (top, right, bottom, left) — great for finding odd values like 5.5px or 14.4px that break your spacing scale.

**🔍 Contrast checker**
Select a text layer and check it against its real background using both **APCA (Lc)** and **WCAG**, with a live preview and clear pass/fail thresholds for every text size.

**📦 Export to CSS**
Turn everything into CSS custom properties in one click. Pick which categories to include, choose HEX/RGB/RGBA, add an optional prefix (`--brand-color-1`, `--brand-gradient-1`, `--brand-spacing-1`…; tokens linked to a Figma style keep the style name), then copy or download the `.css` file.

**Extras**
- Scan the whole page or only visible layers
- Scan just your current selection
- Click any result to locate the layers using it — click again to jump to the next one
- Tooltips on every button
- Light and dark mode (follows your Figma theme by default)
- Resizable window — drag the bottom-right corner
- Works fully offline — no network access, your designs never leave Figma

Ideal for design system audits, developer handoff, accessibility reviews and refactoring legacy files.

---

## Descrição (pt-BR)

O **Lumus** escaneia a página atual (ou só a sua seleção) e revela todos os estilos que o seu design *realmente* usa — não apenas os que estão salvos na biblioteca. Perfeito para auditorias de design, handoff e para limpar inconsistências antes de publicar.

**🎨 Cores**
Todas as cores sólidas em uso, com contagem de usos, onde aparecem (fill, texto, borda), nome do estilo correspondente quando existe, e alternância entre HEX, RGB e RGBA com um clique.

**🌈 Gradientes**
Todos os gradientes com preview, tipo e ângulo, e todos os color stops — prontos para copiar.

**✨ CSS → Style de gradiente no Figma**
Cole qualquer gradiente CSS e transforme em um paint style local com um clique — ou crie o style direto de um gradiente encontrado na página. Aceita `linear-gradient`, `radial-gradient` (com posição e tamanho) e `conic-gradient`, mesh gradients em várias camadas (`background-color` + radiais empilhados + `background-blend-mode`), cores HEX/RGB/HSL, `transparent`, `in oklab` e blocos CSS inteiros copiados do DevTools ou de geradores de gradiente.

**🔤 Tipografia**
Cada combinação de fonte, peso, tamanho, line-height e letter-spacing em uso, agrupada por família, com amostras de texto reais. Encontre aquele título perdido de 36,79px na hora.

**📏 Espaçamento**
Paddings e gaps visualizados em barras, com contagem de usos e lados (top, right, bottom, left) — ótimo para achar valores estranhos como 5.5px ou 14.4px que quebram sua escala de espaçamento.

**🔍 Verificador de contraste**
Selecione uma camada de texto e verifique o contraste contra o fundo real usando **APCA (Lc)** e **WCAG**, com preview ao vivo e limites claros de aprovação para cada tamanho de texto.

**📦 Exportar para CSS**
Transforme tudo em variáveis CSS (custom properties) com um clique. Escolha as categorias, o formato (HEX/RGB/RGBA), adicione um prefixo opcional (`--marca-color-1`, `--marca-gradient-1`, `--marca-spacing-1`…; tokens ligados a um style do Figma mantêm o nome do style) e copie ou baixe o arquivo `.css`.

**Extras**
- Escaneie a página inteira ou só as camadas visíveis
- Escaneie apenas a seleção atual
- Clique em qualquer resultado para localizar as camadas que o usam — clique de novo para ir à próxima
- Tooltips em todos os botões
- Modo claro e escuro (segue o tema do Figma por padrão)
- Janela redimensionável — arraste o canto inferior direito
- Funciona 100% offline — sem acesso à rede, seus designs nunca saem do Figma

Ideal para auditoria de design systems, handoff para devs, revisão de acessibilidade e refatoração de arquivos antigos.

---

## Tags sugeridas

`design system` · `audit` · `css` · `colors` · `typography` · `contrast` · `accessibility` · `apca` · `wcag` · `export` · `handoff` · `spacing` · `gradient` · `mesh gradient` · `css to figma`

---

## Conversor CSS → Style: o que é aceito

| Aceita | Não aceita |
| --- | --- |
| `linear-gradient` com ângulo (`deg`, `turn`, `rad`) ou direção (`to right`…) | `repeating-*-gradient` (sem equivalente no Figma) |
| `radial-gradient` com `circle`/`ellipse`, tamanho por palavra-chave ou %, `at X% Y%` | Posições/tamanhos em px diferentes de `0` |
| `conic-gradient(from Xdeg, …)` | Nomes de cor além de `transparent`, `black`, `white` |
| Várias camadas, `background-color`, `background-blend-mode` | Camadas `url()` (imagens e ruído SVG são ignorados e avisados) |
| HEX, `rgb()`/`rgba()`, `hsl()`/`hsla()`, `in oklab` (interpolado em sRGB) | |
| Várias declarações `background` (vale a última; `-webkit-` só como fallback) | |

Limitação: a camada é tratada como quadrada, então em retângulos um `circle` vira elipse.

---

## Desenvolvimento

```bash
npm install
npm run build      # gera build/code.js e build/ui.html
npm run watch      # rebuild automático ao salvar
npm run typecheck
npm test           # testes do conversor CSS → gradiente
```

No Figma (app desktop): **Plugins → Development → Import plugin from manifest…** e selecione o `manifest.json` deste repositório.

Ícone: `src/assets/icon.svg` (fonte) e `src/assets/icon.png` (128×128, usado na publicação).

## Publicação

1. `npm run build` e 2FA ativo na conta do Figma.
2. **Plugins → Development → Manage plugins in development → ⋯ → Publish**.
3. Preencha nome, tagline e descrição (acima), ícone, capa, screenshots e tags, e envie para revisão.
4. Atualizações: `npm run build` → **⋯ → Publish new version** com notas da versão.
