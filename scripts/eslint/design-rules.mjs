// Dossier's own ESLint rules for the design system (docs/UI_GUIDELINES.md).
// They read JSX className strings and report:
//   no-raw-palette   Tailwind palette colours (text-red-500, bg-violet-500/15…)
//                    outside the places that own them. Status colours come
//                    from the tokens (ok, warn, danger, info, leave…) so they
//                    work in light and dark.
//   no-odd-text-size text-[…px] with a small size that isn't on the scale:
//                    11, 12, 13, 14 and 15 (reading text), plus 10 for grids.
//                    Display sizes (16px and up, figures and headings) pass.
//   icon-button-label <Button size="icon"> without aria-label or aria-labelledby.

const PALETTE = /\b(?:text|bg|border|ring|from|to|via|fill|stroke|divide|outline|decoration)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d{2,3}(?:\/\d+)?\b/g;
const TEXT_PX = /\btext-\[(\d+(?:\.\d+)?)px\]/g;
const ALLOWED_PX = new Set(["10", "11", "12", "13", "14", "15"]);

function classStrings(node) {
  // className="…" or className={"…"} or className={cn("…", cond && "…")}
  const out = [];
  const walk = (n) => {
    if (!n) return;
    if (n.type === "Literal" && typeof n.value === "string") out.push({ node: n, text: n.value });
    else if (n.type === "TemplateLiteral") n.quasis.forEach((q) => out.push({ node: q, text: q.value.cooked ?? "" }));
    else if (n.type === "JSXExpressionContainer") walk(n.expression);
    else if (n.type === "CallExpression") n.arguments.forEach(walk);
    else if (n.type === "ConditionalExpression") { walk(n.consequent); walk(n.alternate); }
    else if (n.type === "LogicalExpression") { walk(n.left); walk(n.right); }
    else if (n.type === "ArrayExpression") n.elements.forEach(walk);
    else if (n.type === "ObjectExpression") n.properties.forEach((p) => p.key && walk(p.key));
  };
  walk(node);
  return out;
}

const noRawPalette = {
  meta: { type: "problem", docs: { description: "Use status tokens, not Tailwind palette colours" }, schema: [] },
  create(context) {
    return {
      JSXAttribute(attr) {
        if (attr.name?.name !== "className" || !attr.value) return;
        for (const { node, text } of classStrings(attr.value)) {
          const hits = text.match(PALETTE);
          if (hits) context.report({ node, message: `Raw palette colour ${hits[0]}: use a token (ok, warn, danger, info, leave, fill-*, line) or a Badge variant so it works in light and dark.` });
        }
      },
    };
  },
};

const noOddTextSize = {
  meta: { type: "suggestion", docs: { description: "Text sizes on the scale: 11, 12, 13, 14 (text-sm)" }, schema: [] },
  create(context) {
    return {
      JSXAttribute(attr) {
        if (attr.name?.name !== "className" || !attr.value) return;
        for (const { node, text } of classStrings(attr.value)) {
          for (const match of text.matchAll(TEXT_PX)) {
            if (Number(match[1]) < 16 && !ALLOWED_PX.has(match[1])) context.report({ node, message: `text-[${match[1]}px] is off the scale: use text-[11px], text-xs (12), text-[13px], text-sm (14) or text-[15px].` });
          }
        }
      },
    };
  },
};

const iconButtonLabel = {
  meta: { type: "problem", docs: { description: "Icon-only buttons need an aria-label" }, schema: [] },
  create(context) {
    return {
      JSXOpeningElement(el) {
        if (el.name?.type !== "JSXIdentifier" || el.name.name !== "Button") return;
        const attrs = el.attributes.filter((a) => a.type === "JSXAttribute");
        const size = attrs.find((a) => a.name.name === "size");
        const value = size?.value?.type === "Literal" ? size.value.value : null;
        if (typeof value !== "string" || !value.startsWith("icon")) return;
        // asChild hands the label to the child (a Link with its own aria-label or text).
        if (attrs.some((a) => ["aria-label", "aria-labelledby", "asChild", "title"].includes(a.name.name))) return;
        if (el.attributes.some((a) => a.type === "JSXSpreadAttribute")) return;
        context.report({ node: el, message: "Icon-only Button needs an aria-label (and a title or Tooltip for sighted users)." });
      },
    };
  },
};

export default { rules: { "no-raw-palette": noRawPalette, "no-odd-text-size": noOddTextSize, "icon-button-label": iconButtonLabel } };
