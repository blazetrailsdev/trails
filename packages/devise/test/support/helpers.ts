import { Devise } from "../../lib/index.js";

type Values = Record<string, unknown>;

export async function swap(
  object: object,
  newValues: Values,
  block: () => void | Promise<void>,
): Promise<void> {
  const oldValues: Values = {};
  try {
    for (const [key, value] of Object.entries(newValues)) {
      oldValues[key] = (object as Values)[key];
      (object as Values)[key] = value;
    }
    clearCachedVariables(newValues);
    await block();
  } finally {
    clearCachedVariables(newValues);
    for (const [key, value] of Object.entries(oldValues)) {
      (object as Values)[key] = value;
    }
  }
}

export function clearCachedVariables(options: Values): void {
  if ("caseInsensitiveKeys" in options || "stripWhitespaceKeys" in options) {
    for (const mapping of Object.values(Devise.mappings)) {
      (mapping.to as unknown as Values)._deviseParameterFilter = null;
    }
  }
}
