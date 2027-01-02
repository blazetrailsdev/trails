import { isPlainHash, rbInspect, toSym } from "@blazetrails/ruby-compat/object";

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function symInspect(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(symInspect).join(", ")}]`;
  if (value === "") return ':""';
  if (isPlainHash(value)) {
    const pairs = Object.entries(value).map(([key, item]) => `${key}: ${symInspect(item)}`);
    return `{${pairs.join(", ")}}`;
  }
  return typeof value === "string" ? rbInspect(toSym(value)) : rbInspect(value ?? null);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function capitalized(name: string): string {
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}
