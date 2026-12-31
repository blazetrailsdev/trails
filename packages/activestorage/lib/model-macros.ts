import { camelize } from "@blazetrails/activesupport";

const ACTIVE_STORAGE = `import("@blazetrails/activestorage")`;
const ACTIVE_RECORD = `import("@blazetrails/activerecord")`;

function attached(
  macro: "hasOneAttached" | "hasManyAttached",
  [name]: readonly unknown[],
  className: string,
) {
  if (typeof name !== "string") return {};
  const one = macro === "hasOneAttached";
  const suffix = camelize(name);
  const plural = one ? "" : "s";
  const association = (record: "Attachment" | "Blob") => {
    const type = `${ACTIVE_STORAGE}.${record}`;
    if (!one) return `${ACTIVE_RECORD}.AssociationProxy<${type}>`;
    const load = record === "Blob" ? `.includes('${name}Blob')` : `.withAttached${suffix}()`;
    const hint = `${load} in the controller, typed Preloaded<${className}, '${name}${record}'>`;
    return `${type} | null | ${ACTIVE_RECORD}.AssociationNotLoaded<${type} | null, ${JSON.stringify(hint)}>`;
  };
  return {
    members: [
      { name: macro, type: `typeof ${ACTIVE_STORAGE}.Model.ClassMethods.${macro}`, static: true },
      { name, type: `${ACTIVE_STORAGE}.${one ? "One" : "Many"}` },
      { name: `set${suffix}`, type: "(attachable: unknown) => Promise<void>" },
      { name: `${name}Attachment${plural}`, type: association("Attachment") },
      { name: `${name}Blob${plural}`, type: association("Blob") },
    ],
    scopes: [`withAttached${suffix}`],
  };
}

/** @noRailsEquivalent PERMANENT */
export function hasOneAttached(args: readonly unknown[], model: { readonly className: string }) {
  return attached("hasOneAttached", args, model.className);
}

/** @noRailsEquivalent PERMANENT */
export function hasManyAttached(args: readonly unknown[], model: { readonly className: string }) {
  return attached("hasManyAttached", args, model.className);
}
