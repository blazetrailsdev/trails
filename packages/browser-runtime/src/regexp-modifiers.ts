const ESCAPE =
  /^\\(?:[pPk][{<][^}>]*[}>]|u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|c[A-Za-z]|.)/su;
const CODE_ESCAPE = /^\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|u\{([0-9a-fA-F]+)\})$/;
const GROUP_OPEN = /^\((?:\?(?:<[A-Za-z_$][\w$]*>|<?[=!:]))?/;
const MODIFIER_OPEN = /^\(\?([ims]*)(?:-([ims]+))?:/;
const QUANTIFIER = /^\{\d+(?:,\d*)?\}/;

function otherCase(c: string): string | null {
  const u = c.toUpperCase();
  const l = c.toLowerCase();
  if (u === l || u.length !== 1 || l.length !== 1) return null;
  return c === u ? l : u;
}

function escapedOtherCase(escape: string): string | null {
  const m = CODE_ESCAPE.exec(escape);
  if (!m) return null;
  return otherCase(String.fromCodePoint(parseInt(m[1] ?? m[2] ?? m[3], 16)));
}

function groupEnd(source: string, start: number): number {
  let depth = 0;
  let inClass = false;
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    if (c === "\\") i++;
    else if (inClass) inClass = c !== "]";
    else if (c === "[") inClass = true;
    else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return i + 1;
  }
  return source.length;
}

function rewrite(source: string, fold: boolean, dotAll: boolean): string {
  let out = "";
  let inClass = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    const rest = source.slice(i);
    if (c === "\\") {
      const escape = ESCAPE.exec(rest)![0];
      i += escape.length - 1;
      const other = fold ? escapedOtherCase(escape) : null;
      if (other === null) out += escape;
      else out += inClass ? `${escape}${other}` : `[${escape}${other}]`;
    } else if (inClass) {
      out += c;
      if (c === "]") {
        inClass = false;
      } else if (fold) {
        const end = source[i + 2];
        if (source[i + 1] === "-" && end !== undefined && end !== "]" && end !== "\\") {
          out += `-${end}`;
          i += 2;
          const a = otherCase(c);
          const b = otherCase(end);
          if (a !== null && b !== null && /^(?:[a-z]{2}|[A-Z]{2})$/.test(c + end)) {
            out += `${a}-${b}`;
          }
        } else {
          out += otherCase(c) ?? "";
        }
      }
    } else if (c === "[") {
      inClass = true;
      out += c;
      if (source[i + 1] === "^") out += source[++i];
      if (source[i + 1] === "]") out += source[++i];
    } else if (c === "(") {
      const modifier = MODIFIER_OPEN.exec(rest);
      if (modifier && modifier[0] !== "(?:") {
        const [open, on = "", off = ""] = modifier;
        const end = groupEnd(source, i);
        const inner = source.slice(i + open.length, end - 1);
        const innerFold = off.includes("i") ? false : fold || on.includes("i");
        const innerDotAll = off.includes("s") ? false : dotAll || on.includes("s");
        out += `(?:${rewrite(inner, innerFold, innerDotAll)})`;
        i = end - 1;
      } else {
        const group = GROUP_OPEN.exec(rest)![0];
        out += group;
        i += group.length - 1;
      }
    } else if (c === "{" && QUANTIFIER.test(rest)) {
      const quantifier = QUANTIFIER.exec(rest)![0];
      out += quantifier;
      i += quantifier.length - 1;
    } else if (dotAll && c === ".") {
      out += "[^]";
    } else {
      const other = fold ? otherCase(c) : null;
      out += other === null ? c : `[${c}${other}]`;
    }
  }
  return out;
}

export function rewriteModifiers(source: string): string {
  return rewrite(source, false, false);
}

function hasModifiers(): boolean {
  try {
    new RegExp("(?i-ms:a)");
    return true;
  } catch {
    return false;
  }
}

export function installRegExpModifiers(): void {
  if (hasModifiers()) return;
  const Native = RegExp;
  const fix = (pattern: unknown) =>
    typeof pattern === "string" && pattern.includes("(?") ? rewriteModifiers(pattern) : pattern;
  globalThis.RegExp = new Proxy(Native, {
    construct: (target, [pattern, flags], newTarget) =>
      Reflect.construct(target, [fix(pattern), flags], newTarget),
    apply: (target, _this, [pattern, flags]) =>
      (target as (p: unknown, f?: string) => RegExp)(fix(pattern), flags),
  });
}
