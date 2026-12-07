import { Shell } from "./shell.js";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";
import { rbObjAsString, rbFSend, rbSetClassPathString } from "@blazetrails/ruby-compat/object";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { chomp } from "@blazetrails/ruby-compat/string/chomp";
import { rbConstWarnIfDeprecated, rbModDeprecateConstant } from "@blazetrails/ruby-compat/variable";
import type { Block } from "@blazetrails/ruby-compat/hash";
import { MiniMagick } from "./mini-magick.js";

type BlockPass<F> = F & Pick<Block<unknown>, keyof Block<unknown>>;
type Arg =
  | string
  | number
  | bigint
  | boolean
  | symbol
  | null
  | undefined
  | Record<string, unknown>
  | (object & { apply?: never });

/** @noRailsEquivalent PERMANENT */
export type CliTool = Tool & { [option: string]: (...args: unknown[]) => CliTool };

export class Tool {
  /** @internal */
  declare _name: string;
  /** @internal */
  declare _args: string[];
  /** @internal */
  declare _options: { [x: string]: unknown };
  /** @noRailsEquivalent PERMANENT */
  declare static Animate: typeof Tool;
  /** @noRailsEquivalent PERMANENT */
  declare static Compare: typeof Tool;
  /** @noRailsEquivalent PERMANENT */
  declare static Composite: typeof Tool;
  /** @noRailsEquivalent PERMANENT */
  declare static Conjure: typeof Tool;
  /** @noRailsEquivalent PERMANENT */
  declare static Convert: typeof Tool;
  /** @noRailsEquivalent PERMANENT */
  declare static Display: typeof Tool;
  /** @noRailsEquivalent PERMANENT */
  declare static Identify: typeof Tool;
  /** @noRailsEquivalent PERMANENT */
  declare static Import: typeof Tool;
  /** @noRailsEquivalent PERMANENT */
  declare static Magick: typeof Tool;
  /** @noRailsEquivalent PERMANENT */
  declare static Mogrify: typeof Tool;
  /** @noRailsEquivalent PERMANENT */
  declare static Montage: typeof Tool;
  /** @noRailsEquivalent PERMANENT */
  declare static Stream: typeof Tool;
  static CREATION_OPERATORS: string[] = [
    "xc",
    "canvas",
    "logo",
    "rose",
    "gradient",
    "radial-gradient",
    "plasma",
    "pattern",
    "text",
    "pango",
  ];

  static new(
    name: string,
    options: Record<string, unknown> | BlockPass<(instance: CliTool) => unknown> | undefined = {},
    block?: BlockPass<(instance: CliTool) => unknown>,
  ): CliTool | Promise<unknown> {
    if (rbBlockGivenP(options)) {
      block = options as BlockPass<(instance: CliTool) => unknown>;
      options = {};
    }
    const instance = new this(name, options as Record<string, unknown>);
    if (block != null) {
      return Promise.resolve((block as (instance: CliTool) => unknown)(instance as CliTool)).then(
        () => instance.call(),
      );
    } else {
      return instance as CliTool;
    }
  }

  get name() {
    return this._name;
  }

  get args() {
    return this._args;
  }

  constructor(name: string, { ...options }: Record<string, unknown> = {}) {
    this._name = name;
    this._args = [];
    this._options = options;
  }

  async call(
    { ...options }: Record<string, unknown> = {},
    block?: (stdout: string | Uint8Array, stderr: string, status: number | null) => unknown,
  ): Promise<string | Uint8Array> {
    options = { ...this._options, ...options };
    if (block != null) {
      options.warnings = false;
    }
    const shell = new Shell();
    const [stdout, stderr, status] = await shell.run(this.command(), { ...options });
    if (block != null) {
      /** @inventedArm forceEncoding — PERMANENT */
      await block(forceEncoding(stdout, "UTF-8"), stderr, status);
    }
    /** @inventedArm forceEncoding — PERMANENT */
    return chomp(forceEncoding(stdout, "UTF-8"), "\n");
  }

  command(): string[] {
    return [...this.executable(), ...this.args];
  }

  executable() {
    const exe = rbObjDup(rbFArray(MiniMagick.cliPrefix)) as string[];
    if (MiniMagick.isImagemagick7() && this.name !== "magick") {
      exe.push("magick");
    }
    if ((MiniMagick.graphicsmagick ?? false) !== false) {
      exe.push("gm");
    }
    exe.push(this.name);
    return exe;
  }

  append(arg: unknown) {
    this.args.push(rbObjAsString(arg));
    return this;
  }

  mergeBang(newArgs: unknown[]) {
    for (const arg of newArgs) {
      this.append(arg);
    }
    return this;
  }

  plus(...values: unknown[]) {
    this.args[this.args.length - 1] = this.args.at(-1)!.replace(/^-/m, "+");
    this.mergeBang(values);
    return this;
  }

  stack(...args: Arg[] | [...Arg[], BlockPass<(tool: CliTool) => unknown>]) {
    const block = rbBlockGivenP(args.at(-1))
      ? (args.pop() as (tool: CliTool) => unknown)
      : undefined;
    this.append("(");
    for (const value of args) {
      if (
        value instanceof Map ||
        (value != null && Object.getPrototypeOf(value) === Object.prototype)
      ) {
        for (const [key, val] of value instanceof Map ? value : Object.entries(value)) {
          rbFSend(this, key, ...(val == null ? [] : Array.isArray(val) ? val : [val]));
        }
      } else if (typeof value === "string") {
        this.append(value);
      }
    }
    if (block != null) {
      block(this as unknown as CliTool);
    }
    return this.append(")");
  }

  stdin() {
    return this.append("-");
  }

  stdout() {
    return this.append("-");
  }

  xc(value: unknown = null) {
    this.append(`xc:${value ?? ""}`);
    return this;
  }

  canvas(value: unknown = null) {
    this.append(`canvas:${value ?? ""}`);
    return this;
  }

  logo(value: unknown = null) {
    this.append(`logo:${value ?? ""}`);
    return this;
  }

  rose(value: unknown = null) {
    this.append(`rose:${value ?? ""}`);
    return this;
  }

  gradient(value: unknown = null) {
    this.append(`gradient:${value ?? ""}`);
    return this;
  }

  radialGradient(value: unknown = null) {
    this.append(`radial-gradient:${value ?? ""}`);
    return this;
  }

  plasma(value: unknown = null) {
    this.append(`plasma:${value ?? ""}`);
    return this;
  }

  pattern(value: unknown = null) {
    this.append(`pattern:${value ?? ""}`);
    return this;
  }

  text(value: unknown = null) {
    this.append(`text:${value ?? ""}`);
    return this;
  }

  pango(value: unknown = null) {
    this.append(`pango:${value ?? ""}`);
    return this;
  }

  clone(...args: unknown[]) {
    this.append("-clone");
    this.mergeBang(args);
    return this;
  }

  methodMissing(name: string, ...args: unknown[]) {
    const option = `-${name.replaceAll("_", "-")}`;
    this.append(option);
    this.mergeBang(args);
    return this;
  }
}
{
  for (const tool of [
    "animate",
    "compare",
    "composite",
    "conjure",
    "convert",
    "display",
    "identify",
    "import",
    "magick",
    "mogrify",
    "montage",
    "stream",
  ]) {
    const Name = tool[0].toUpperCase() + tool.slice(1);
    const klass = class extends Tool {
      constructor(...args: unknown[]) {
        super(tool, ...(args as [Record<string, unknown>?]));
      }
    };
    Object.defineProperty(Tool, Name, {
      get() {
        rbConstWarnIfDeprecated(Tool, Name);
        return klass;
      },
      set(value: unknown) {
        Object.defineProperty(Tool, Name, {
          value,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      },
      enumerable: true,
      configurable: true,
    });
    rbSetClassPathString(klass, Tool, Name);
    rbModDeprecateConstant(Tool, Name);
  }
}

Object.setPrototypeOf(
  Tool.prototype,
  new Proxy(Object.create(Object.getPrototypeOf(Tool.prototype) as object) as object, {
    get(target, name, receiver: Tool) {
      if (
        typeof name === "symbol" ||
        name in target ||
        PROTOCOL_PROBES.has(name) ||
        Object.hasOwn(receiver, "constructor")
      )
        return Reflect.get(target, name, receiver);
      return (...args: unknown[]) =>
        receiver.methodMissing(
          name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
          ...args,
        );
    },
  }),
);
