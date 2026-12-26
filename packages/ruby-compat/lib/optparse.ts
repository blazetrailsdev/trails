import { ArgumentError } from "./argument-error.js";
import { File } from "./file.js";
import { STDOUT } from "./io.js";
import { kernelCatch } from "./kernel-catch.js";
import { kernelFloat } from "./kernel-float.js";
import { kernelInteger } from "./kernel-integer.js";
import { rbCNilClass, rbObjAsString } from "./object.js";
import { rbCFloat, rbCInteger, rbCNumeric } from "./numeric-class.js";
import { abort, ARGV, env, exit, rbProgname } from "./process-adapter.js";
import { toF } from "./numeric.js";
import { rational } from "./rational.js";
import { rbEqual } from "./rb-equal.js";
import { RuntimeError } from "./runtime-error.js";
import { Shellwords } from "./shellwords.js";

type SwitchBlock = (...values: unknown[]) => unknown;
type SummarizeArgs = [Set<string>, Set<string>, number, number, string];
type ErrorBlock = (exc: ParseError) => void;
type Into = { into?: Record<string, unknown> | null };
type SwitchConv = (...m: (string | null | undefined)[]) => unknown;
type SwitchType = abstract new (...args: never[]) => unknown;
type SwitchStyle = (new (...args: ConstructorParameters<typeof Switch>) => Switch) &
  Pick<typeof Switch, "guess" | "incompatibleArgumentStyles" | "pattern">;
type SwitchOpt = string | RegExp | SwitchType | SwitchBlock;

/** `OptionParser::ParseError`, `vendor/ruby/v3.3.11/lib/optparse.rb:2122`. */
class ParseError extends RuntimeError {
  /** @noRailsEquivalent PERMANENT */
  static Reason = "parse error";
  /** @noRailsEquivalent PERMANENT */
  args: string[];

  /** @noRailsEquivalent PERMANENT */
  constructor(...args: string[]) {
    super("");
    this.args = args;
    this.message = this.buildMessage();
  }

  /** @noRailsEquivalent PERMANENT */
  setOption(opt: string, eq: unknown): this {
    if (eq) this.args[0] = opt;
    else this.args.unshift(opt);
    this.message = this.buildMessage();
    return this;
  }

  /** @noRailsEquivalent PERMANENT */
  get reason(): string {
    return (this.constructor as typeof ParseError).Reason;
  }

  private buildMessage(): string {
    return `${this.reason}: ${this.args.join(" ")}`;
  }
}

/** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/optparse.rb:2189`. */
class AmbiguousOption extends ParseError {
  static override Reason = "ambiguous option";
}
/** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/optparse.rb:2196`. */
class NeedlessArgument extends ParseError {
  static override Reason = "needless argument";
}
/** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/optparse.rb:2203`. */
class MissingArgument extends ParseError {
  static override Reason = "missing argument";
}
/** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/optparse.rb:2210`. */
class InvalidOption extends ParseError {
  static override Reason = "invalid option";
}

/** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/optparse.rb:2217`. */
class InvalidArgument extends ParseError {
  static override Reason = "invalid argument";
}

/** `OptionParser::Switch`, `vendor/ruby/v3.3.11/lib/optparse.rb:512`. */
abstract class Switch {
  static NoArgument: typeof NoArgument;
  static RequiredArgument: typeof RequiredArgument;
  static OptionalArgument: typeof OptionalArgument;
  static PlacedArgument: typeof PlacedArgument;

  /** `Switch.guess`, `vendor/ruby/v3.3.11/lib/optparse.rb:519-532`. */
  static guess(this: SwitchStyle, arg: string): SwitchStyle {
    const t =
      arg === ""
        ? this
        : /^=?\[/.test(arg)
          ? Switch.OptionalArgument
          : /^\s+\[/.test(arg)
            ? Switch.PlacedArgument
            : Switch.RequiredArgument;
    if (!(this === t || t.prototype instanceof this)) this.incompatibleArgumentStyles(arg, t);
    return t;
  }

  /** `Switch.incompatible_argument_styles`, `vendor/ruby/v3.3.11/lib/optparse.rb:534-537`. */
  static incompatibleArgumentStyles(arg: string, t: SwitchStyle): void {
    const style = "OptionParser::Switch::";
    throw new ArgumentError(
      `${arg}: incompatible argument styles\n  ${style}${this.name}, ${style}${t.name}`,
    );
  }

  /** `Switch.pattern`, `vendor/ruby/v3.3.11/lib/optparse.rb:539-541`. */
  static pattern: SwitchType = rbCNilClass;

  constructor(
    readonly pattern: RegExp | null = null,
    readonly conv: SwitchConv | null = null,
    readonly short: string[] | null = null,
    readonly long: string[] | null = null,
    readonly arg: string | null = null,
    readonly desc: string[] = [],
    readonly block: SwitchBlock | null = null,
  ) {}

  /** `Switch#parse_arg`, `vendor/ruby/v3.3.11/lib/optparse.rb:556-574`. */
  protected parseArg(
    arg: string,
    error: (exc: ParseError) => void,
  ): [string | null, (string | null | undefined)[]] {
    if (!this.pattern) return [null, [arg]];
    this.pattern.lastIndex = 0;
    const m = this.pattern.exec(arg);
    this.pattern.lastIndex = 0;
    if (!m) {
      error(new InvalidArgument(arg));
      return [arg, []];
    }
    const s = m[0];
    if (!arg.startsWith(s)) throw new InvalidArgument(arg);
    if (s.length === arg.length) return [null, Array.from(m, (v) => v ?? null)];
    error(new InvalidArgument(arg));
    return [arg.slice(s.length), Array.from(m, (v) => v ?? null)];
  }

  /** `Switch#conv_arg`, `vendor/ruby/v3.3.11/lib/optparse.rb:581-588`. */
  protected convArg(
    arg: string | null,
    val: (string | null | undefined)[] = [],
  ): [string | null, unknown] {
    return [arg, this.conv ? this.conv(...val) : (val[0] ?? null)];
  }

  /** `Switch#summarize`, `vendor/ruby/v3.3.11/lib/optparse.rb:603-638`. */
  summarize(
    sdone: Set<string>,
    ldone: Set<string>,
    width: number,
    max: number,
    indent: string,
    block: (l: string) => void,
  ): void {
    const sopts = (this.short ?? []).filter((s) => !sdone.has(s) && sdone.add(s));
    const lopts = (this.long ?? []).filter((s) => !ldone.has(s) && ldone.add(s));
    if (sopts.length === 0 && lopts.length === 0) return;

    const left = [sopts.join(", ")];
    const right = [...this.desc];

    let s: string | undefined;
    while ((s = lopts.shift()) !== undefined) {
      let l = left.at(-1)!.length + s.length;
      if (left.length === 1 && this.arg) l += this.arg.length;
      if (!(l < max || sopts.length === 0)) left.push("");
      left[left.length - 1] += (left.at(-1) === "" ? " ".repeat(4) : ", ") + s;
    }

    if (this.arg) {
      left[0] += left.length > 1 ? this.arg.replace(/^(\[?)=/, "$1") + "," : this.arg;
    }
    const longest = () => Math.max(0, ...left.map((ss) => ss.length));
    let mlen = longest();
    while (mlen > width && left.length > 0) {
      let l = left.shift()!;
      if (l.length === mlen) mlen = longest();
      if (l.length < width && right[0]) l = l.padEnd(width) + " " + right.shift()!;
      block(indent + l);
    }

    while (left.length > 0 || right.length > 0) {
      let l = left.shift() ?? "";
      const r = right.shift();
      if (r) l = l.padEnd(width) + " " + r;
      block(indent + l);
    }
  }

  /** `Switch#add_banner`, `vendor/ruby/v3.3.11/lib/optparse.rb:640-646`. */
  addBanner(to: string): string {
    if (!(this.short || this.long)) {
      const s = this.desc.join("");
      if (s !== "") to += " [" + s + "]...";
    }
    return to;
  }

  /** `Switch#match_nonswitch?`, `vendor/ruby/v3.3.11/lib/optparse.rb:648-650`. */
  isMatchNonswitch(str: string): boolean {
    if (this.short || this.long) return false;
    return this.pattern != null && str.search(this.pattern) !== -1;
  }

  /** `Switch#switch_name`, `vendor/ruby/v3.3.11/lib/optparse.rb:655-657`. */
  switchName(): string {
    return (this.long?.[0] ?? this.short![0]).replace(/^-+(?:\[no-\])?/, "");
  }

  abstract parse(
    arg: string | null,
    argv: string[],
    error: (exc: ParseError) => void,
  ): [string | null, unknown];
}

/** `Switch::NoArgument`, `vendor/ruby/v3.3.11/lib/optparse.rb:703`. */
class NoArgument extends Switch {
  parse(
    arg: string | null,
    _argv: string[],
    error: (exc: ParseError) => void,
  ): [string | null, unknown] {
    if (arg != null) error(new NeedlessArgument(arg));
    return this.convArg(arg);
  }

  static override incompatibleArgumentStyles(): void {}
  static override pattern: SwitchType = Object;
}

/** `Switch::RequiredArgument`, `vendor/ruby/v3.3.11/lib/optparse.rb:728`. */
class RequiredArgument extends Switch {
  parse(arg: string | null, argv: string[]): [string | null, unknown] {
    if (arg == null) {
      if (argv.length === 0) throw new MissingArgument();
      arg = argv.shift()!;
    }
    return this.convArg(
      ...this.parseArg(arg, (exc) => {
        throw exc;
      }),
    );
  }
}

/** `Switch::OptionalArgument`, `vendor/ruby/v3.3.11/lib/optparse.rb:749`. */
class OptionalArgument extends Switch {
  parse(arg: string | null, _argv: string[], error: ErrorBlock): [string | null, unknown] {
    if (arg != null) return this.convArg(...this.parseArg(arg, error));
    return this.convArg(arg);
  }
}

/** `Switch::PlacedArgument`, `vendor/ruby/v3.3.11/lib/optparse.rb:770`. */
class PlacedArgument extends Switch {
  parse(arg: string | null, argv: string[], error: ErrorBlock): [string | null, unknown] {
    const val = arg ?? argv[0];
    if (arg == null && (val == null || /^-./.test(val))) return [null, null];
    const [rest, value] = this.convArg(...this.parseArg(val, error));
    if (arg != null) return [null, value];
    argv.shift();
    return [rest, value];
  }
}

Object.assign(Switch, { NoArgument, RequiredArgument, OptionalArgument, PlacedArgument });

/** `OptionParser::Completion`, `vendor/ruby/v3.3.11/lib/optparse.rb:440`. */
const Completion = {
  /** `Completion.regexp`, `vendor/ruby/v3.3.11/lib/optparse.rb:441-443`. */
  regexp(key: string, icase: boolean): RegExp {
    const quoted = key.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");
    return new RegExp("^" + quoted.replace(/\w+\b/g, "$&\\w*"), icase ? "i" : "");
  },
};

/**
 * `OptionParser::OptionMap` (`vendor/ruby/v3.3.11/lib/optparse.rb:501`), a Hash
 * with `Completion#complete` (`:467-490`). An ambiguous key throws
 * `AmbiguousOption` where Ruby throws `:ambiguous` to `OptionParser#complete`.
 */
class OptionMap extends Map<string | RegExp | null, Switch> {
  override set(key: string | RegExp | null, value: Switch): this {
    if (key instanceof RegExp) {
      for (const k of this.keys()) if (rbEqual(k, key)) key = k;
    }
    return super.set(key, value);
  }

  /** `Completion#candidate`, `vendor/ruby/v3.3.11/lib/optparse.rb:445-464`. */
  candidate(key: string, icase = false, pat: RegExp | null = null): [string, Switch][] {
    pat ??= Completion.regexp(key, icase);
    const candidates: [string, Switch][] = [];
    for (const [k, v] of this) {
      if (k instanceof RegExp) {
        if (key.search(k) !== -1) candidates.push(["", v]);
      } else if (k != null && pat.test(k)) candidates.push([k, v]);
    }
    return candidates;
  }

  complete(key: string, icase = false): [string, Switch] | undefined {
    const candidates = this.candidate(key, icase).sort((a, b) => a[0].length - b[0].length);
    if (candidates.length === 0) return undefined;
    let [cn, sw] = candidates.shift()!;
    for (const [kn, v] of candidates) {
      if (sw === v) continue;
      if (cn.startsWith(kn)) {
        [sw, cn] = [v, kn];
        continue;
      } else if (kn.startsWith(cn)) {
        continue;
      }
      throw new AmbiguousOption(key);
    }
    return [key, sw];
  }
}

/** `OptionParser::List`, `vendor/ruby/v3.3.11/lib/optparse.rb:800`. */
class List {
  atype = new Map<SwitchType, [RegExp | null, SwitchConv | null]>();
  short = new OptionMap();
  long = new OptionMap();
  list: (Switch | string | string[])[] = [];

  /** `List#accept`, `vendor/ruby/v3.3.11/lib/optparse.rb:837-848`. */
  accept(t: SwitchType, pat: RegExp | null, block: SwitchConv | null): void {
    this.atype.set(t, [pat, block]);
  }

  /** `List#update`, `vendor/ruby/v3.3.11/lib/optparse.rb:865-871`. */
  private update(sw: Switch | string[], sopts: (string | RegExp | null)[], lopts: string[]): void {
    for (const o of sopts) this.short.set(o, sw as Switch);
    for (const o of lopts) this.long.set(o, sw as Switch);
    const used = new Set([...this.short.values(), ...this.long.values()]);
    this.list = this.list.filter((o) => !(o instanceof Switch) || used.has(o));
  }

  /** `List#prepend`, `vendor/ruby/v3.3.11/lib/optparse.rb:885-888`. */
  prepend(sw: Switch | string[], sopts: (string | RegExp | null)[], lopts: string[]): void {
    this.update(sw, sopts, lopts);
    this.list.unshift(sw);
  }

  /** `List#append`, `vendor/ruby/v3.3.11/lib/optparse.rb:901-904`. */
  append(sw: Switch | string[], sopts: (string | RegExp | null)[], lopts: string[]): void {
    this.update(sw, sopts, lopts);
    this.list.push(sw);
  }

  /** `List#search`, `vendor/ruby/v3.3.11/lib/optparse.rb:910-915`. */
  search<Id extends "atype" | "short" | "long">(
    id: Id,
    key: Parameters<List[Id]["get"]>[0],
  ): NonNullable<ReturnType<List[Id]["get"]>> | null;
  search<Id extends "atype" | "short" | "long", T>(
    id: Id,
    key: Parameters<List[Id]["get"]>[0],
    block: (val: NonNullable<ReturnType<List[Id]["get"]>>) => T,
  ): T | null;
  search(id: "atype" | "short" | "long", key: unknown, block?: (val: never) => unknown): unknown {
    const list = this[id] as Map<unknown, unknown>;
    if (!list.has(key)) return null;
    const val = list.get(key) as never;
    return block ? block(val) : val;
  }

  /** `List#complete`, `vendor/ruby/v3.3.11/lib/optparse.rb:923-925`. */
  complete(id: "short" | "long", opt: string, icase = false): [string, Switch] | undefined {
    return this[id].complete(opt, icase);
  }

  /** `List#each_option`, `vendor/ruby/v3.3.11/lib/optparse.rb:934-936`. */
  eachOption(block: (opt: Switch | string | string[]) => void): void {
    this.list.forEach((opt) => block(opt));
  }

  /** `List#summarize`, `vendor/ruby/v3.3.11/lib/optparse.rb:943-959`. */
  summarize(args: SummarizeArgs, block: (l: string) => void): void {
    const sum: string[] = [];
    for (const opt of [...this.list].reverse()) {
      if (opt instanceof Switch) {
        const s: string[] = [];
        opt.summarize(...args, (l) => s.push(l));
        sum.push(...s.reverse());
      } else if (opt.length === 0) sum.push("");
      else if (Array.isArray(opt)) sum.push(...[...opt].reverse());
      else sum.push(...opt.match(/[^\n]*\n|[^\n]+$/g)!.reverse());
    }
    for (const l of sum.reverse()) block(l);
  }

  /** `List#add_banner`, `vendor/ruby/v3.3.11/lib/optparse.rb:961-967`. */
  addBanner(to: string): string {
    for (const opt of this.list) {
      if (opt instanceof Switch) {
        to = opt.addBanner(to);
      }
    }
    return to;
  }
}

/** What `throw :terminate, arg` throws (`vendor/ruby/v3.3.11/lib/optparse.rb:1167-1172`). */
class Terminate {
  constructor(readonly arg: string | null = null) {}
}

/** `OptionParser::DefaultList`, `vendor/ruby/v3.3.11/lib/optparse.rb:1019-1021`. */
const DefaultList = new List();
DefaultList.short.set("-", new NoArgument(null, null, null, null, null, [], () => {}));
DefaultList.long.set(
  "",
  new NoArgument(null, null, null, null, null, [], () => {
    throw new Terminate();
  }),
);

const decimal = "\\d+(?:_\\d+)*";
const binary = "b[01]+(?:_[01]+)*";
const hex = "x[\\da-f]+(?:_[\\da-f]+)*";
const octal = `0(?:[0-7]+(?:_[0-7]+)*|${binary}|${hex})?`;
const float = `(?:${decimal}(?=(.)?)(?:\\.(?:${decimal})?)?|\\.${decimal})(?:E[-+]?${decimal})?`;
const real = `[-+]?(?:${octal}|${float})`;

/** `accept(Object)`, `vendor/ruby/v3.3.11/lib/optparse.rb:1970`. */
DefaultList.accept(Object, /[^]*/, (s) => s ?? true);
/** `accept(NilClass)`, `vendor/ruby/v3.3.11/lib/optparse.rb:1972`. */
DefaultList.accept(rbCNilClass, /[^]*/, (s) => s ?? null);
/** `accept(Integer)`, `vendor/ruby/v3.3.11/lib/optparse.rb:1990-1996`. */
DefaultList.accept(rbCInteger, new RegExp(`^[-+]?(?:${octal}|${decimal})$`, "i"), (s) => {
  if (s == null) return null;
  try {
    return kernelInteger(s);
  } catch (e) {
    if (e instanceof ArgumentError) throw new InvalidArgument(s);
    throw e;
  }
});
/** `accept(Float)`, `vendor/ruby/v3.3.11/lib/optparse.rb:2003`. */
DefaultList.accept(rbCFloat, new RegExp(`^[-+]?${float}$`, "i"), (s) =>
  s == null ? null : toF(s),
);
/** `accept(Numeric)`, `vendor/ruby/v3.3.11/lib/optparse.rb:2010-2018`. */
DefaultList.accept(rbCNumeric, new RegExp(`^(${real})(?:/(${real}))?$`, "i"), (s, d, f, n) => {
  if (n != null) return rational(d!, n);
  else if (f != null) return kernelFloat(s);
  else return kernelInteger(s);
});

/** @noRailsEquivalent PERMANENT — `OptionParser`, `vendor/ruby/v3.3.11/lib/optparse.rb:427`. */
export class OptionParser {
  /** @noRailsEquivalent PERMANENT */
  static ParseError = ParseError;
  /** @noRailsEquivalent PERMANENT */
  static AmbiguousOption = AmbiguousOption;
  /** @noRailsEquivalent PERMANENT */
  static NeedlessArgument = NeedlessArgument;
  /** @noRailsEquivalent PERMANENT */
  static MissingArgument = MissingArgument;
  /** @noRailsEquivalent PERMANENT */
  static InvalidOption = InvalidOption;
  /** @noRailsEquivalent PERMANENT */
  static InvalidArgument = InvalidArgument;
  /** @noRailsEquivalent PERMANENT */
  static Switch = Switch;

  private _programName: string | null = null;
  private _banner: string | null;
  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/lib/optparse.rb:1147 */
  summaryWidth: number;
  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/lib/optparse.rb:1148 */
  summaryIndent: string;
  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/lib/optparse.rb:1223 */
  defaultArgv: string[] = ARGV;
  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/lib/optparse.rb:1265-1267 */
  version: string | (string | number)[] | null = null;
  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/lib/optparse.rb:1272-1274 */
  release: string | null = null;
  private _stack: List[] = [DefaultList, new List(), new List()];

  /** @noRailsEquivalent PERMANENT — vendor/ruby/v3.3.11/lib/optparse.rb:1143 */
  constructor(banner: string | null = null, width = 32, indent = " ".repeat(4)) {
    this._banner = banner;
    this.summaryWidth = width;
    this.summaryIndent = indent;
    this.addOfficious();
  }

  /**
   * @noRailsEquivalent PERMANENT — `OptionParser#add_officious` (`vendor/ruby/v3.3.11/lib/optparse.rb:1156-1161`),
   * with `Officious`'s `--help` and `--version` (`:1050-1101`).
   */
  addOfficious(): void {
    const long = this.base.long;
    const help = () => {
      STDOUT.puts(this.help());
      exit();
    };
    const version = () => {
      const v = this.ver() ?? abort(`${this.programName}: version unknown`);
      STDOUT.puts(v);
      exit();
    };
    long.set("help", new NoArgument(null, null, null, null, null, [], help));
    long.set("version", new OptionalArgument(null, null, null, null, null, [], version));
  }

  /** @noRailsEquivalent PERMANENT */
  get banner(): string {
    if (this._banner == null) {
      this._banner = `Usage: ${this.programName} [options]`;
      this._banner = this.visit("addBanner", this._banner);
    }
    return this._banner;
  }

  set banner(banner: string) {
    this._banner = banner;
  }

  /** @noRailsEquivalent PERMANENT — `OptionParser#top`, `vendor/ruby/v3.3.11/lib/optparse.rb:1298-1300`. */
  get top(): List {
    return this._stack.at(-1)!;
  }

  /** @noRailsEquivalent PERMANENT — `OptionParser#base`, `vendor/ruby/v3.3.11/lib/optparse.rb:1305-1307`. */
  get base(): List {
    return this._stack[1];
  }

  /** @noRailsEquivalent PERMANENT */
  get programName(): string {
    return this._programName ?? File.basename(rbProgname(), ".*");
  }

  set programName(programName: string) {
    this._programName = programName;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/optparse.rb:1279-1285`. */
  ver(): string | null {
    const v = this.version;
    if (v == null) return null;
    let str = `${this.programName} ${[v].flat().join(".")}`;
    if (this.release != null) str += ` (${this.release})`;
    return str;
  }

  /** @noRailsEquivalent PERMANENT */
  separator(string: string): void {
    this.top.list.push(string);
  }

  /** @noRailsEquivalent PERMANENT */
  on(...opts: SwitchOpt[]): this {
    this.top.append(...this._makeSwitch(opts));
    return this;
  }

  /** @noRailsEquivalent PERMANENT — `on_tail`, `vendor/ruby/v3.3.11/lib/optparse.rb:1597`. */
  onTail(...opts: SwitchOpt[]): this {
    this.base.append(...this._makeSwitch(opts));
    return this;
  }

  /** `OptionParser#notwice`, `vendor/ruby/v3.3.11/lib/optparse.rb:1386-1393`. */
  private notwice<T>(obj: T, prv: unknown, msg: string): T {
    if (!(prv == null || rbEqual(prv, obj))) {
      throw new ArgumentError(`argument ${msg} given twice: ${rbObjAsString(obj)}`);
    }
    return obj;
  }

  /** @noRailsEquivalent PERMANENT */
  static SPLAT_PROC: SwitchConv = (...a) => (a.length <= 1 ? (a[0] ?? null) : a);

  /** `OptionParser#make_switch`, `vendor/ruby/v3.3.11/lib/optparse.rb:1402-1533`. */
  private _makeSwitch(
    opts: SwitchOpt[],
  ): [sw: Switch | string[], short: (string | RegExp | null)[], long: string[]] {
    const short: (string | RegExp | null)[] = [];
    const [long, ldesc, sdesc, desc]: string[][] = [[], [], [], []];
    let block: SwitchBlock | null = null;
    let arg: string | null = null;
    let klass: SwitchType | null = null;
    let [pattern, defaultPattern]: (RegExp | null)[] = [null, null];
    let conv: SwitchConv | null = null;
    let style: SwitchStyle | null = null;
    let defaultStyle: SwitchStyle = Switch.NoArgument;
    for (const o of opts) {
      const atype = typeof o === "function" ? this.search("atype", o as SwitchType) : null;
      if (atype) {
        klass = this.notwice(o as SwitchType, klass, "type");
        [defaultPattern, conv] = atype;
        continue;
      }
      if (o instanceof RegExp) {
        pattern = this.notwice(o, pattern, "pattern");
        conv = OptionParser.SPLAT_PROC;
        continue;
      }
      let m: RegExpMatchArray | null;
      if (typeof o === "function") {
        block = this.notwice(o as SwitchBlock, block, "block");
      } else if ((m = o.match(/^--([^[\]=\s]*)(.+)?/))) {
        const [, q, a] = m;
        if (a != null) {
          const o = this.notwice(rbCNilClass, klass, "type");
          defaultStyle = defaultStyle.guess((arg = a));
          if (!defaultPattern) [defaultPattern, conv] = this.search("atype", o)!;
        }
        ldesc.push(`--${q}`);
        long.push(q.toLowerCase().replace(/_/g, "-"));
      } else if ((m = o.match(/^-(.)(.+)?/))) {
        const [, q, a] = m;
        if (a != null) {
          const o = this.notwice(rbCNilClass, klass, "type");
          defaultStyle = defaultStyle.guess((arg = a));
          if (!defaultPattern) [defaultPattern, conv] = this.search("atype", o)!;
        }
        sdesc.push(`-${q}`);
        short.push(q);
      } else if (o.startsWith("=")) {
        style = this.notwice(defaultStyle.guess((arg = o)), style, "style");
        if (!defaultPattern) [defaultPattern, conv] = this.search("atype", Object)!;
      } else if (o !== "") desc.push(o);
    }

    if (!defaultPattern) [defaultPattern, conv] = this.search("atype", defaultStyle.pattern)!;
    let s: Switch | string[];
    if (!(short.length === 0 && long.length === 0)) {
      s = new (style ?? defaultStyle)(
        pattern ?? defaultPattern,
        conv,
        sdesc,
        ldesc,
        arg,
        desc,
        block,
      );
    } else if (!block) {
      if (style || pattern) throw new ArgumentError("no switch given");
      s = desc;
    } else {
      short.push(pattern);
      s = new (style ?? defaultStyle)(pattern, conv, null, null, arg, desc, block);
    }
    return [s, short, long];
  }

  /** @noRailsEquivalent PERMANENT — `OptionParser#search`, `vendor/ruby/v3.3.11/lib/optparse.rb:1841-1847`. */
  search<Id extends "atype" | "short" | "long">(
    id: Id,
    key: Parameters<List[Id]["get"]>[0],
  ): NonNullable<ReturnType<List[Id]["get"]>> | null {
    for (const el of [...this._stack].reverse()) {
      const k = el.search(id, key);
      if (k != null) return k;
    }
    return null;
  }

  /** `OptionParser#complete`, `vendor/ruby/v3.3.11/lib/optparse.rb:1858-1868`. */
  private _complete(typ: "short" | "long", opt: string, icase = false): Switch {
    const exact = this.search(typ, opt);
    if (exact !== null) return exact;
    for (const el of [...this._stack].reverse()) {
      const found = el.complete(typ, opt, icase);
      if (found !== undefined) return found[1];
    }
    throw new InvalidOption(opt);
  }

  private async _parseInOrder(
    argv: string[],
    setter: ((name: string, val: unknown) => void) | null = null,
    nonopt: (arg: string) => unknown = (a) => {
      throw new Terminate(a);
    },
  ): Promise<string[]> {
    try {
      let arg: string | undefined;
      while ((arg = argv.shift()) !== undefined) {
        let m: RegExpMatchArray | null;
        if ((m = arg.match(/^--([^=]*)(?:=(.*))?/s))) {
          const opt = m[1].replace(/_/g, "-");
          const rest = m[2] ?? null;
          let sw: Switch;
          try {
            sw = this._complete("long", opt, true);
          } catch (e) {
            if (e instanceof ParseError) throw e.setOption(arg, true);
            throw e;
          }
          try {
            let [, val] = sw.parse(rest, argv, (exc) => {
              throw exc;
            });
            if (sw.block) val = await sw.block(val);
            setter?.(sw.switchName(), val);
          } catch (e) {
            if (e instanceof ParseError) throw e.setOption(arg, rest != null);
            throw e;
          }
        } else if ((m = arg.match(/^-(.)((=).*|.+)?/s))) {
          let eq: unknown = m[3];
          const rest = m[2] ?? null;
          const opt = m[1];
          let hasArg: unknown = eq;
          let val: unknown = rest;
          let sw: Switch | null;
          try {
            sw = this.search("short", opt);
            if (!sw) {
              try {
                sw = this._complete("short", opt);
                val = arg.replace(/^-/, "");
                hasArg = true;
              } catch (e) {
                if (!(e instanceof InvalidOption)) throw e;
                sw = this._complete("long", opt);
                eq ||= rest == null;
              }
            }
          } catch (e) {
            if (e instanceof ParseError) throw e.setOption(arg, true);
            throw e;
          }
          let next: string | null;
          try {
            [next, val] = sw.parse(val as string | null, argv, (exc) => {
              if (eq) throw exc;
            });
          } catch (e) {
            if (e instanceof ParseError) throw e.setOption(arg, arg.length > 2);
            throw e;
          }
          if (hasArg && !eq && arg === `-${next}`) throw new InvalidOption(arg);
          try {
            if (next != null && (rest == null || (next = next.replace(/^-*/, "-")) !== "-")) {
              argv.unshift(next);
            }
            if (sw.block) val = await sw.block(val);
            setter?.(sw.switchName(), val);
          } catch (e) {
            if (e instanceof ParseError) throw e.setOption(arg, arg.length > 2);
            throw e;
          }
        } else {
          const nonswitch = arg;
          await kernelCatch("prune", async () => {
            const opts: (Switch | string | string[])[] = [];
            this.visit("eachOption", (sw0) => opts.push(sw0));
            for (const sw of opts) {
              if (sw instanceof Switch && sw.isMatchNonswitch(nonswitch)) {
                await sw.block!(nonswitch);
              }
            }
            await nonopt(nonswitch);
          });
        }
      }
    } catch (e) {
      if (!(e instanceof Terminate)) throw e;
      if (e.arg != null) argv.unshift(e.arg);
    }
    const sws: Switch[] = [];
    this.visit("search", "short", null, (sw) => sws.push(sw));
    for (const sw of sws) if (!sw.pattern) await sw.block!(...argv);
    return argv;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/optparse.rb:1619-1622`. */
  async order(
    argv: readonly string[] = [],
    { into = null }: Into = {},
    nonopt?: (arg: string) => unknown,
  ): Promise<string[]> {
    return this.orderBang([...argv], { into }, nonopt);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/optparse.rb:1628-1631`. */
  async orderBang(
    argv: string[] = this.defaultArgv,
    { into = null }: Into = {},
    nonopt?: (arg: string) => unknown,
  ): Promise<string[]> {
    const setter = into && ((name: string, val: unknown) => void (into[name] = val));
    return this._parseInOrder(argv, setter, nonopt);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/optparse.rb:1728-1731`. */
  async permute(argv: readonly string[] = [], options: Into = {}): Promise<string[]> {
    return this.permuteBang([...argv], options);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/optparse.rb:1737-1742`. */
  async permuteBang(argv: string[] = this.defaultArgv, options: Into = {}): Promise<string[]> {
    const nonopts: string[] = [];
    await this.orderBang(argv, options, (arg) => nonopts.push(arg));
    argv.unshift(...nonopts);
    return argv;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/optparse.rb:1751-1754`. */
  async parse(argv: readonly string[] = [], options: Into = {}): Promise<string[]> {
    return this.parseBang([...argv], options);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/optparse.rb:1760-1766`. */
  async parseBang(argv: string[] = this.defaultArgv, options: Into = {}): Promise<string[]> {
    if (env.POSIXLY_CORRECT != null) return this.orderBang(argv, options);
    else return this.permuteBang(argv, options);
  }

  /** @noRailsEquivalent PERMANENT */
  async environment(name: string): Promise<void> {
    const value = env[name] ?? env[name.toUpperCase()];
    if (value == null || value === "") return;
    await this.parse(Shellwords.shellwords(value));
  }

  /**
   * `OptionParser#visit`, `vendor/ruby/v3.3.11/lib/optparse.rb:1830-1835`. A JS
   * string cannot be appended to in place (docs/porting/strings.md, "Ruby Strings are JS
   * string primitives"), so each `add_banner` result is threaded into the next
   * call and returned where Ruby mutates its argument and returns `nil`.
   *
   * @inventedArm return — PERMANENT
   * @noRailsEquivalent PERMANENT
   */
  visit(id: "addBanner", to: string): string;
  /** @noRailsEquivalent PERMANENT */
  visit(id: "eachOption", block: (opt: Switch | string | string[]) => void): void;
  /** @noRailsEquivalent PERMANENT */
  visit(id: "search", typ: "short" | "long", opt: string | null, block: (sw: Switch) => void): void;
  /** @noRailsEquivalent PERMANENT */
  visit(id: "addBanner" | "eachOption" | "search", ...args: unknown[]): unknown {
    for (const el of [...this._stack].reverse()) {
      const to = (el[id] as (...args: unknown[]) => unknown).apply(el, args);
      if (id === "addBanner") args = [to];
    }
    return args[0];
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/optparse.rb:1337-1342`. */
  summarize(
    to: string[] = [],
    width = this.summaryWidth,
    max = width - 1,
    indent = this.summaryIndent,
  ): string[] {
    const args: SummarizeArgs = [new Set(), new Set(), width, max, indent];
    for (const el of [...this._stack].reverse()) {
      el.summarize(args, (l) => to.push(l.endsWith("\n") ? l : l + "\n"));
    }
    return to;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/optparse.rb:1347`. */
  help(): string {
    return this.summarize([this.banner.replace(/\n?$/, "\n")]).join("");
  }

  /** @noRailsEquivalent PERMANENT */
  toString(): string {
    return this.help();
  }
}
