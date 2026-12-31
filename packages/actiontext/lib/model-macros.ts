import { camelize } from "@blazetrails/activesupport";

const RICH_TEXT = `import("@blazetrails/actiontext/rich-text.js").RichText`;
const ACTIVE_RECORD = `import("@blazetrails/activerecord")`;

/** @noRailsEquivalent PERMANENT */
export function hasRichText(
  [name]: readonly unknown[],
  { className }: { readonly className: string },
) {
  if (typeof name !== "string") return {};
  const suffix = camelize(name);
  const associationName = `richText${suffix}`;
  const scope = `with${camelize(associationName)}`;
  const hint = `.${scope}() in the controller, typed Preloaded<${className}, '${associationName}'>`;
  return {
    members: [
      { name, type: RICH_TEXT },
      { name: `is${suffix}`, type: "() => Promise<boolean>" },
      { name: `set${suffix}`, type: "(body: unknown) => Promise<void>" },
      {
        name: associationName,
        type: `${RICH_TEXT} | null | ${ACTIVE_RECORD}.AssociationNotLoaded<${RICH_TEXT} | null, ${JSON.stringify(hint)}>`,
      },
    ],
    scopes: [scope, `${scope}AndEmbeds`],
  };
}
