import { regexpEscape, rbRegSUnion, rbRegToS } from "@blazetrails/ruby-compat/regexp";
import { Ast } from "../nodes/node.js";
import { Cat, Group } from "../nodes/node.js";
import type { Dot, Literal, Node, Or, Slash, Star } from "../nodes/node.js";
import { FormatBuilder, Format, Visitor } from "../visitors.js";

type Requirement = RegExp | string;
type Matchers = Record<string, Requirement | Requirement[]>;

function escapeCharClass(s: string): string {
  return s.replace(/[\]\\^-]/g, "\\$&");
}

/** @noRailsEquivalent PERMANENT */
function unicodeFlag(requirements: ReadonlyArray<Requirement | Requirement[] | undefined>): string {
  const flat = requirements.flat();
  if (flat.some((r) => r instanceof RegExp && r.flags.includes("v"))) return "v";
  return flat.some((r) => r instanceof RegExp && r.unicode) ? "u" : "";
}

export class AnchoredRegexp extends Visitor {
  protected readonly _separator: string;
  protected readonly _matchers: Matchers;
  private readonly _separatorRe: string;

  constructor(separator: string, matchers: Matchers) {
    super();
    this._separator = separator;
    this._matchers = matchers;
    this._separatorRe = `([^${escapeCharClass(separator)}]+)`;
  }

  override accept(node: Node): RegExp {
    return new RegExp(
      `^${this.visit(node)}(?=\\n?$)`,
      unicodeFlag(node.findAll((n) => n.isSymbol()).map((n) => this._matchers[n.toSym()])),
    );
  }

  protected override visitCAT(node: Node): string {
    const cat = node as Cat;
    return `${this.visit(cat.left as Node) as string}${this.visit(cat.right) as string}`;
  }

  protected override visitSYMBOL(node: Node): string {
    const name = node.toSym();
    if (!Object.hasOwn(this._matchers, name)) return this._separatorRe;
    const re = this._matchers[name];
    return `(${rbRegToS(rbRegSUnion(...[re].flat()))})`;
  }

  protected override visitGROUP(node: Node): string {
    return `(?:${this.visit(node.left as Node) as string})?`;
  }

  /** @inventedArm replace — PERMANENT */
  protected override visitLITERAL(node: Node): string {
    return regexpEscape((node as Literal).left as string).replace(/\\([\s\S])/g, (m, c: string) =>
      "-# ".includes(c) ? c : m,
    );
  }

  /** @inventedArm replace — PERMANENT */
  protected override visitDOT(node: Node): string {
    return regexpEscape((node as Dot).left as string).replace(/\\([\s\S])/g, (m, c: string) =>
      "-# ".includes(c) ? c : m,
    );
  }

  protected override visitSLASH(node: Node): string {
    return (node as Slash).left as string;
  }

  protected override visitSTAR(node: Node): string {
    const re = this._matchers[(node as Star).left.toSym()];
    return re != null ? `(${re instanceof RegExp ? rbRegToS(re) : String(re)})` : "(.+)";
  }

  protected override visitOR(node: Node): string {
    const children = (node as Or).children().map((n) => this.visit(n) as string);
    return `(?:${children.join("|")})`;
  }
}

export class UnanchoredRegexp extends AnchoredRegexp {
  override accept(node: Node): RegExp {
    const path = this.visit(node) as string;
    return path === "/"
      ? new RegExp(`^/`)
      : new RegExp(
          `^${path}(?:\\b|(?=\\n?$)|/)`,
          unicodeFlag(node.findAll((n) => n.isSymbol()).map((n) => this._matchers[n.toSym()])),
        );
  }
}

export class MatchData {
  readonly names: readonly string[];
  private readonly _offsets: readonly number[];
  private readonly _match: RegExpMatchArray;

  constructor(names: readonly string[], offsets: readonly number[], match: RegExpMatchArray) {
    this.names = names;
    this._offsets = offsets;
    this._match = match;
  }

  get captures(): readonly (string | undefined)[] {
    return Array.from(new Array(this.length - 1), (_, i) => this.at(i + 1));
  }

  get namedCaptures(): Record<string, string | undefined> {
    const caps = this.captures;
    const out: Record<string, string | undefined> = {};
    this.names.forEach((n, i) => {
      out[n] = caps[i];
    });
    return out;
  }

  at(x: number): string | undefined {
    const idx = this._offsets.at(x - 1)! + x;
    return this._match[idx];
  }

  get length(): number {
    return this._offsets.length;
  }

  postMatch(): string {
    const matched = this._match[0] ?? "";
    const start = (this._match.index ?? 0) + matched.length;
    return (this._match.input ?? "").slice(start);
  }

  toString(): string {
    return this._match[0] ?? "";
  }
}

export class Pattern {
  ast: Ast | null;
  readonly spec: Node;
  readonly requirements: Matchers;
  readonly anchored: boolean;
  readonly names: readonly string[];

  private readonly _separators: string;
  private _optionalNames: readonly string[] | null = null;
  private _requiredNames: readonly string[] | null = null;
  private _re: RegExp | null = null;
  private _offsets: readonly number[] | null = null;
  private _requirementsAnchoredCache?: Record<string, RegExp>;

  constructor(ast: Ast, requirements: Matchers, separators: string, anchored: boolean) {
    const normalizedTree = normalizeLeadingOptionalSpec(ast.root);
    if (normalizedTree !== ast.root) {
      ast = new Ast(normalizedTree, true);
    }
    this.ast = ast;
    this.spec = ast.root;
    this.requirements = requirements;
    this._separators = separators;
    this.anchored = anchored;
    this.names = ast.names;
    const flat: Record<string, RegExp> = {};
    for (const [k, v] of Object.entries(requirements)) {
      if (v instanceof RegExp) flat[k] = v;
    }
    if (Object.keys(flat).length > 0) ast.requirements = flat;
  }

  buildFormatter(): Format {
    return new FormatBuilder().accept(this.spec);
  }

  eagerLoadBang(): void {
    void this.requiredNames;
    void this.offsets;
    this.toRegexp();
    this.ast = null;
  }

  isRequirementsAnchored(): boolean {
    if (!this.ast) return true;
    const terminals = this.ast.terminals;
    for (let i = 1; i < terminals.length; i++) {
      const s = terminals[i];
      if (s.type === "DOT" || s.type === "SLASH") continue;
      const back = terminals[i - 1];
      const fwd = terminals[i + 1];
      if (s.isSymbol() && Array.isArray(this.requirements[s.toSym()])) return false;
      if (back.isLiteral()) return false;
      if (fwd && fwd.isLiteral()) return false;
    }
    return true;
  }

  get requiredNames(): readonly string[] {
    if (this._requiredNames) return this._requiredNames;
    const opt = new Set(this.optionalNames);
    this._requiredNames = this.names.filter((n) => !opt.has(n));
    return this._requiredNames;
  }

  get optionalNames(): readonly string[] {
    return (this._optionalNames ??= [
      ...new Set(
        this.spec
          .findAll((node) => node.isGroup())
          .flatMap((group) => group.findAll((node) => node.isSymbol()))
          .map((node) => node.name),
      ),
    ]);
  }

  match(other: string): MatchData | undefined {
    const match = other.match(this.toRegexp());
    if (!match) return undefined;
    return new MatchData(this.names, this.offsets, match);
  }

  isMatch(other: string): boolean {
    return this.toRegexp().test(other);
  }

  get source(): string {
    return this.toRegexp().source;
  }

  /** @missingRailsName separators — PERMANENT */
  toRegexp(): RegExp {
    if (this._re) return this._re;
    this._re = new this.regexpVisitor(this._separators, this.requirements).accept(this.spec);
    return this._re;
  }

  get requirementsForMissingKeysCheck(): Record<string, RegExp> {
    if (this._requirementsAnchoredCache) return this._requirementsAnchoredCache;
    this._requirementsAnchoredCache = Object.fromEntries(
      Object.entries(this.requirements).map(([key, regex]) => [
        key,
        new RegExp(
          `^${regex instanceof RegExp ? rbRegToS(regex) : String(regex)}(?=\\n?$)`,
          unicodeFlag([regex]),
        ),
      ]),
    );
    return this._requirementsAnchoredCache;
  }

  /** @internal */
  private get regexpVisitor(): typeof AnchoredRegexp {
    return this.anchored ? AnchoredRegexp : UnanchoredRegexp;
  }

  /** @internal */
  private get offsets(): readonly number[] {
    if (this._offsets == null) {
      const offsets: number[] = [0];

      this.spec
        .findAll((n) => n.isSymbol())
        .forEach((node) => {
          if (Object.hasOwn(this.requirements, node.toSym())) {
            const reqs = this.requirements[node.toSym()];
            const re = new RegExp(
              `${rbRegToS(rbRegSUnion(...[reqs].flat()))}|`,
              unicodeFlag([reqs]),
            );
            const m = re.exec("");
            offsets.push((m ? m.length - 1 : 0) + offsets[offsets.length - 1]);
          } else {
            offsets.push(offsets[offsets.length - 1]);
          }
        });

      this._offsets = offsets;
    }
    return this._offsets;
  }
}

/** @internal */
function normalizeLeadingOptionalSpec(spec: Node): Node {
  const parts = flattenCat(spec);
  if (parts.length < 2 || parts[0].type !== "SLASH") return spec;
  const second = parts[1];
  if (!second.isGroup()) return spec;
  const innerParts = flattenCat(second.left as Node);
  if (innerParts.length < 2 || innerParts[0].type !== "SLASH") return spec;
  const allOptional = parts.slice(1).every((p) => p.isGroup());
  const newParts = allOptional
    ? [parts[0], new Group(buildCat(innerParts.slice(1))), ...parts.slice(2)]
    : parts.slice(1);
  return buildCat(newParts);
}

/** @internal */
function flattenCat(node: Node): Node[] {
  const out: Node[] = [];
  const walk = (n: Node): void => {
    if (n.isCat()) {
      walk((n as Cat).left as Node);
      walk((n as Cat).right);
    } else {
      out.push(n);
    }
  };
  walk(node);
  return out;
}

/** @internal */
function buildCat(parts: readonly Node[]): Node {
  return parts.slice(1).reduce((acc, n) => new Cat(acc, n), parts[0]);
}
