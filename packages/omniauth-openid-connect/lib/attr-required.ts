import { StandardError } from "@blazetrails/ruby-compat/standard-error";

/** @noRailsEquivalent PERMANENT */
export class AttrMissing extends StandardError {}

/** @noRailsEquivalent PERMANENT */
export function attrMissingBang(attributes: Record<string, unknown>): void {
  const attrMissing = Object.keys(attributes).filter((key) => {
    const value = attributes[key];
    return value == null || value === "" || (Array.isArray(value) && value.length === 0);
  });
  if (attrMissing.length > 0) throw new AttrMissing(`'${attrMissing.join("', '")}' required.`);
}
