const SPACE = " \\t\\r\\n\\f\\v";
const WORD = "[\\p{Alphabetic}\\p{M}\\p{Nd}\\p{Pc}\\xb2\\xb3\\xb9\\xbc-\\xbe]";

const ESCAPES: Readonly<Record<string, string>> = {
  A: "^",
  z: "$",
  Z: "(?=\\n?$)",
  h: "[0-9a-fA-F]",
  H: "[^0-9a-fA-F]",
  s: `[${SPACE}]`,
  S: `[^${SPACE}]`,
  b: `(?:(?<=${WORD})(?!${WORD})|(?<!${WORD})(?=${WORD}))`,
  B: `(?:(?<=${WORD})(?=${WORD})|(?<!${WORD})(?!${WORD}))`,
};

const CLASS_ESCAPES: Readonly<Record<string, string>> = {
  h: "0-9a-fA-F",
  H: "\\0-\\x2f:-@G-`g-\\u{10ffff}",
  s: SPACE,
  S: "\\0-\\x08\\x0e-\\x1f!-\\u{10ffff}",
  b: "\\b",
};

const ESCAPE = /\\(?:x[0-7][\da-fA-F]|u[\da-fA-F]{4}|u\{[\da-fA-F]+\}|[pP]\{\w+\}|[^])/y;

const GROUP = /\((?:\?(?:[:=!]|<[=!]|<[A-Za-z_]\w*>)|(?!\?))/y;

function escaped(token: string, isInClass: boolean, isIgnoreCase: boolean): string | null {
  const c = token[1];
  if (token.length > 2) return /^p$/i.test(c) && isIgnoreCase ? null : token;
  const own = isInClass ? CLASS_ESCAPES : ESCAPES;
  if (Object.hasOwn(own, c)) return own[c];
  if (/[wWdDtnrfv]/.test(c)) return token;
  if (c === "a" || c === "e") return c === "a" ? "\\x07" : "\\x1b";
  if (/\w/.test(c)) return null;
  return /[\^$\\.*+?()[\]{}|/]/.test(c) || (isInClass && c === "-") ? token : c;
}

export function jsRegexp(source: string, options: string): string | null {
  const isIgnoreCase = options.includes("i");
  let out = "";
  let isInClass = false;
  for (let i = 0; i < source.length;) {
    const c = source[i];
    if (c === "\\") {
      ESCAPE.lastIndex = i;
      const token = ESCAPE.exec(source)?.[0];
      const written = token === undefined ? null : escaped(token, isInClass, isIgnoreCase);
      if (written === null) return null;
      out += written;
      i += token!.length;
      continue;
    }
    if (isInClass) {
      if (c === "[" || source.startsWith("&&", i)) return null;
      isInClass = c !== "]";
      out += c;
    } else if (c === "[") {
      if (/^\^?\]/.test(source.slice(i + 1))) return null;
      isInClass = true;
      out += c;
    } else if (c === "(") {
      GROUP.lastIndex = i;
      const token = GROUP.exec(source)?.[0];
      if (token === undefined) return null;
      out += token;
      i += token.length;
      continue;
    } else if (options.includes("x") && /[\s#]/.test(c)) {
      i += /^(?:\s|#.*)/.exec(source.slice(i))![0].length;
      continue;
    } else if (c === ".") out += options.includes("m") ? "[^]" : "[^\\n]";
    else if (c === "^") out += "(?:^|(?<=\\n)(?=[^]))";
    else if (c === "$") out += "(?![^\\n])";
    else out += c;
    i++;
  }
  try {
    return String(new RegExp(out, isIgnoreCase ? "iu" : "u"));
  } catch {
    return null;
  }
}
