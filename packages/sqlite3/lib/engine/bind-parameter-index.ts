/**
 * @internal
 * @noRailsEquivalent CONVERGEABLE sqlite3-engine-module-surface-ruling
 */
export function bindParameterIndex(sql: string, name: string): number {
  const code = stripLiterals(sql);
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const prefix = name.startsWith("?") ? "" : "[:@$]";
  return new RegExp(`${prefix}${escaped}(?![\\w$])`).test(code) ? 1 : 0;
}

/** @internal */
function stripLiterals(sql: string): string {
  return sql.replace(
    /'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|--[^\n]*|\/\*[^]*?(?:\*\/|$)/g,
    (literal) => " ".repeat(literal.length),
  );
}

/**
 * @internal
 * @noRailsEquivalent CONVERGEABLE sqlite3-engine-module-surface-ruling
 */
export function bindParameterTokens(sql: string): [offset: number, token: string, index: number][] {
  return walkBindParameters(sql).tokens;
}

/**
 * @internal
 * @noRailsEquivalent CONVERGEABLE sqlite3-engine-module-surface-ruling
 */
export function bindParameterNames(sql: string): (string | null)[] {
  return walkBindParameters(sql).names;
}

/** @internal */
function walkBindParameters(sql: string): {
  names: (string | null)[];
  tokens: [number, string, number][];
} {
  const names: (string | null)[] = [];
  const tokens: [number, string, number][] = [];
  for (const { 0: token, index: offset } of stripLiterals(sql).matchAll(/\?\d*|[:@$][\w$]+/g)) {
    let index: number;
    if (token === "?") {
      names.push(null);
      index = names.length;
    } else if (token.startsWith("?")) {
      index = Number(token.slice(1));
      while (names.length < index) names.push(null);
    } else {
      if (!names.includes(token)) names.push(token);
      index = names.indexOf(token) + 1;
    }
    tokens.push([offset, token, index]);
  }
  return { names, tokens };
}
