import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { isPlainHash, rbFSend } from "@blazetrails/ruby-compat/object";
import type { Builder } from "./builder.js";
import { ImageProcessing } from "./namespaces.js";

type OperationBlock = (...args: unknown[]) => unknown;

export type Operation = [string, unknown[]] | [string, unknown[], OperationBlock];

export interface Options {
  source: unknown;
  loader: Record<string, unknown>;
  saver: Record<string, unknown>;
  format: string | null;
  operations: Operation[];
  processor: unknown;
  instrumenter?: (options: Record<string, unknown>, block: () => unknown) => unknown;
  [key: string]: unknown;
}

type OperationOptions = Record<string, unknown>;
type Resize = (width: number | null, height: number | null, options?: OperationOptions) => Builder;

export interface Operations {
  resizeToLimit: Resize;
  resizeToFit: Resize;
  resizeToFill: Resize;
  resizeAndPad: Resize;
  resizeToCover: Resize;
  rotate(degrees: number, options?: OperationOptions): Builder;
  composite(overlay?: unknown, ...args: unknown[]): Builder;
}

export interface ChainableHost extends Operations {
  Processor?: unknown;
  source(file: unknown): Builder;
  convert(format: string | null): Builder;
  loader(options?: Record<string, unknown>): Builder;
  saver(options?: Record<string, unknown>): Builder;
  instrumenter(block: Options["instrumenter"]): Builder;
  apply(operations: Record<string, unknown> | [string, unknown][]): ChainableHost;
  operation(
    name: string,
    ...args: [...args: unknown[], block: OperationBlock] | unknown[]
  ): Builder;
  call(file?: unknown, options?: { destination?: string | null; save?: boolean }): Promise<unknown>;
  branch(newOptions?: Record<string, unknown>): Builder;
  methodMissing(
    name: string,
    ...args: [...args: unknown[], block: OperationBlock] | unknown[]
  ): unknown;
  [operation: string]: unknown;
}

export const Chainable = {
  source(this: ChainableHost, file: unknown): Builder {
    return this.branch({ source: file });
  },

  convert(this: ChainableHost, format: string | null): Builder {
    return this.branch({ format });
  },

  loader(this: ChainableHost, options: Record<string, unknown> = {}): Builder {
    return this.branch({ loader: options });
  },

  saver(this: ChainableHost, options: Record<string, unknown> = {}): Builder {
    return this.branch({ saver: options });
  },

  instrumenter(this: ChainableHost, block: Options["instrumenter"]): Builder {
    return this.branch({ instrumenter: block });
  },

  apply(
    this: ChainableHost,
    operations: Record<string, unknown> | [string, unknown][],
  ): ChainableHost {
    const pairs = Array.isArray(operations) ? operations : Object.entries(operations);
    return pairs.reduce<ChainableHost>((builder, [name, argument]) => {
      if (argument === true || argument == null) {
        return rbFSend(builder, name) as ChainableHost;
      } else if (Array.isArray(argument)) {
        return rbFSend(builder, name, ...argument) as ChainableHost;
      } else if (isPlainHash(argument)) {
        return rbFSend(builder, name, argument) as ChainableHost;
      } else {
        return rbFSend(builder, name, argument) as ChainableHost;
      }
    }, this);
  },

  operation(
    this: ChainableHost,
    name: string,
    ...args: [...args: unknown[], block: OperationBlock] | unknown[]
  ): Builder {
    const block = rbBlockGivenP(args.at(-1)) ? [args.pop() as () => unknown] : [];
    return this.branch({ operations: [[name, args, ...block] as Operation] });
  },

  call(
    this: ChainableHost,
    file: unknown = null,
    { destination = null, ...callOptions }: { destination?: string | null; save?: boolean } = {},
  ): Promise<unknown> {
    const options: Record<string, unknown> = {};
    if (file != null && file !== false) options.source = file;
    if (destination != null) options.destination = destination;

    return this.branch(options).callBang(callOptions);
  },

  branch(this: ChainableHost, newOptions: Record<string, unknown> = {}): Builder {
    let options: Options;
    if (this instanceof ImageProcessing.Builder!) {
      options = this.options;
    } else {
      options = { ...DEFAULT_OPTIONS, processor: this.Processor };
    }

    const merged: Record<string, unknown> = { ...options };
    for (const [key, newValue] of Object.entries(newOptions)) {
      if (!Object.hasOwn(options, key)) {
        merged[key] = newValue;
        continue;
      }
      const oldValue = options[key];
      switch (key) {
        case "loader":
        case "saver":
          merged[key] = { ...(oldValue as object), ...(newValue as object) };
          break;
        case "operations":
          merged[key] = [...(oldValue as Operation[]), ...(newValue as Operation[])];
          break;
        default:
          merged[key] = newValue;
      }
    }

    return new ImageProcessing.Builder!(Object.freeze(merged) as Options);
  },

  /** @internal */
  methodMissing(
    this: ChainableHost,
    name: string,
    ...args: [...args: unknown[], block: OperationBlock] | unknown[]
  ): unknown {
    if (/^is[A-Z]/.test(name)) {
      throw new NoMethodError(
        `undefined method '${name}' for an instance of ${this.constructor.name}`,
        name,
        args,
      );
    }
    if (name.endsWith("Bang")) {
      return (rbFSend(this, name.slice(0, -"Bang".length), ...args) as ChainableHost).call();
    }

    return this.operation(name, ...args);
  },
};

export const DEFAULT_OPTIONS: Options = Object.freeze({
  source: null,
  loader: {},
  saver: {},
  format: null,
  operations: [],
  processor: null,
});

/** @noRailsEquivalent PERMANENT */
export function chainableProxy(host: object): void {
  const layer = Object.create(Object.getPrototypeOf(host) as object, {
    then: {
      configurable: true,
      writable: true,
      value(
        this: ChainableHost,
        resolve?: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown,
      ) {
        return this.call().then(resolve, reject);
      },
    },
  }) as object;
  Object.setPrototypeOf(
    host,
    new Proxy(layer, {
      get(target, name, receiver) {
        if (
          typeof name === "symbol" ||
          name in target ||
          name === "constructor" ||
          PROTOCOL_PROBES.has(name) ||
          Object.hasOwn(receiver as object, "constructor")
        ) {
          return Reflect.get(target, name, receiver);
        }
        return (...args: unknown[]) => (receiver as ChainableHost).methodMissing(name, ...args);
      },
    }),
  );
}

ImageProcessing.Chainable = Chainable;
