export const STRUCTURE_SQL_DIALECTS = ["postgresql", "mysql", "sqlite"] as const;

export type StructureSqlDialect = (typeof STRUCTURE_SQL_DIALECTS)[number];

interface Token {
  kind: "word" | "name" | "string" | "other";
  value: string;
  start: number;
  end: number;
  line: number;
}

const COMMON = String.raw`(?<space>\s+|--[^\n]*|/\*(?!M?!)[^]*?\*/|/\*M!999999\\-[^]*?\*/)`;
const REST = String.raw`(?<word>[A-Za-z_\u0080-\uffff][\w$\u0080-\uffff]*)|\d+(?:\.\d+)?|::|[^]`;
const TOKENS: Record<StructureSqlDialect, string> = {
  postgresql: [
    COMMON,
    String.raw`(?<close>^\\[^\n]*)`,
    String.raw`[eE]'(?<string>(?:[^'\\]|\\[^]|'')*)'`,
    String.raw`\$(?<tag>\w*)\$[^]*?\$\k<tag>\$`,
    String.raw`'(?<quoted>(?:[^']|'')*)'|"(?<name>(?:[^"]|"")*)"`,
    REST,
  ].join("|"),
  mysql: [
    COMMON,
    String.raw`(?<open>/\*M?!\d*)|(?<close>\*/)|^DELIMITER (?<delimiter>\S+)`,
    String.raw`'(?<string>(?:[^'\\]|\\[^]|'')*)'|${"`"}(?<name>(?:[^${"`"}]|${"``"})*)${"`"}`,
    REST,
  ].join("|"),
  sqlite: [
    COMMON,
    String.raw`'(?<quoted>(?:[^']|'')*)'|"(?<name>(?:[^"]|"")*)"`,
    String.raw`${"`"}(?<tick>[^${"`"}]*)${"`"}|\[(?<bracket>[^\]]*)\]`,
    REST,
  ].join("|"),
};

const ESCAPES: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", 0: "\0", Z: "\x1a" };

export function unescapeString(text: string): string {
  return text.replace(/\\([^])|''/g, (_, char = "'") => ESCAPES[char] ?? char);
}

function nest(open: string[], { kind, value }: Token): void {
  const mark = /word|other/.test(kind) ? value.toUpperCase() : "";
  if (/^([([]|CASE)$/.test(mark)) open.push(mark);
  else if (/^[)\]]$/.test(mark) || (mark === "END" && open.at(-1) === "CASE")) open.pop();
}

export class SqlCursor {
  #i = 0;

  constructor(
    private readonly sql: string,
    private readonly tokens: readonly Token[],
  ) {}

  get text(): string {
    return this.#slice(0, this.tokens.length);
  }

  get line(): number {
    return (this.tokens[this.#i] ?? this.tokens.at(-1))?.line ?? 1;
  }

  get isDone(): boolean {
    return this.#i >= this.tokens.length;
  }

  #slice(from: number, to: number): string {
    return from < to ? this.sql.slice(this.tokens[from].start, this.tokens[to - 1].end) : "";
  }

  copy(): SqlCursor {
    return new SqlCursor(this.sql, this.tokens.slice(this.#i));
  }

  isAt(words: string): boolean {
    return words.split(" ").every((word, i) => {
      const { kind, value } = this.tokens[this.#i + i] ?? {};
      return /word|other/.test(kind ?? "") && value?.toUpperCase() === word;
    });
  }

  accept(...words: string[]): boolean {
    const isFound = this.isAt(words.join(" "));
    if (isFound) this.#i += words.join(" ").split(" ").length;
    return isFound;
  }

  acceptAny(...words: string[]): string | undefined {
    return words.find((word) => this.accept(word));
  }

  string(): string {
    return this.tokens[this.#i++]?.value ?? "";
  }

  path(): string[] {
    const path = [this.string()];
    while (this.accept(".")) path.push(this.string());
    return path;
  }

  name(): string {
    this.accept("IF", "NOT", "EXISTS");
    const path = this.path();
    return (path[0] === "public" ? path.slice(1) : path).join(".");
  }

  #close(): number {
    const open: string[] = [];
    for (let i = this.#i; i < this.tokens.length; i++) {
      nest(open, this.tokens[i]);
      if (open.length === 0) return i;
    }
    return this.tokens.length;
  }

  groupText(): string {
    const close = this.#close();
    const text = this.#slice(this.#i + 1, close);
    this.#i = close + 1;
    return text;
  }

  group(): SqlCursor[] {
    const close = this.#close();
    const parts: Token[][] = [[]];
    const open: string[] = [];
    for (const token of this.tokens.slice(this.#i + 1, close)) {
      nest(open, token);
      if (token.kind === "other" && token.value === "," && open.length === 0) parts.push([]);
      else parts.at(-1)!.push(token);
    }
    this.#i = close + 1;
    return parts.filter((part) => part.length > 0).map((part) => new SqlCursor(this.sql, part));
  }

  until(words: readonly string[], isFirstKept = false): string {
    const from = this.#i;
    if (isFirstKept) this.#i = this.#close() + 1;
    while (!this.isDone && !words.some((word) => this.isAt(word))) this.#i = this.#close() + 1;
    return this.#slice(from, Math.min(this.#i, this.tokens.length));
  }

  rest(): string {
    return this.until([]);
  }
}

function isInRoutineBody(c: SqlCursor): boolean {
  if (!c.accept("CREATE")) return false;
  c.accept("OR", "REPLACE");
  if (!c.acceptAny("FUNCTION", "PROCEDURE")) return false;
  c.until(["BEGIN ATOMIC"]);
  if (!c.accept("BEGIN", "ATOMIC")) return false;
  c.until(["END"]);
  return c.isDone;
}

export function* sqlStatements(sql: string, dialect: StructureSqlDialect): Generator<SqlCursor> {
  let tokens: Token[] = [];
  let line = 1;
  let delimiter = ";";
  for (let at = 0; at < sql.length;) {
    const [head, tail] = [tokens.slice(0, 3), tokens.slice(-2)].map((t) =>
      t.map(({ kind, value }) => (/word|other/.test(kind) ? value : "")).join(" "),
    );
    const isTrigger = dialect === "sqlite" && /^CREATE (\w+ )?TRIGGER\b/i.test(head);
    const isInBody = () =>
      isTrigger
        ? !/^; END$/i.test(tail)
        : dialect === "postgresql" && isInRoutineBody(new SqlCursor(sql, tokens));
    if (sql.startsWith(delimiter, at) && !isInBody()) {
      if (tokens.length > 0) yield new SqlCursor(sql, tokens);
      tokens = [];
      at += delimiter.length;
      continue;
    }
    const pattern = new RegExp(TOKENS[dialect], "my");
    pattern.lastIndex = at;
    const { 0: text, groups: found } = pattern.exec(sql)!;
    const { space, open, close, word, ...groups } = found!;
    if (groups.delimiter) delimiter = groups.delimiter;
    if (!(space || open || close || groups.delimiter)) {
      const name = groups.name ?? groups.tick ?? groups.bracket;
      const escaped = groups.string && unescapeString(groups.string);
      const string = groups.quoted?.replaceAll("''", "'") ?? escaped;
      const value = name?.replace(/(["`])\1/g, "$1") ?? string ?? text;
      const bare = word === undefined ? "other" : "word";
      const kind = name !== undefined ? "name" : string !== undefined ? "string" : bare;
      tokens.push({ kind, value, start: at, end: at + text.length, line });
    }
    line += text.split("\n").length - 1;
    at += text.length;
  }
  if (tokens.length > 0) yield new SqlCursor(sql, tokens);
}
