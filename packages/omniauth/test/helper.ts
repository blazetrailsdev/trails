import { Hash } from "@blazetrails/ruby-compat/hash";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import {
  isPlainHash,
  rbInspect,
  rbModToS,
  rbProcCall,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { OmniAuth } from "../lib/omniauth.js";
import { Strategy, type Options, type StrategyHost } from "../lib/strategy.js";
import type { ClassMethods, ClassMethodsHost } from "../lib/strategy/class-methods.js";

OmniAuth.config().logger = new Logger(null);
OmniAuth.config().setRequestValidationPhase(null);

type Env = Record<string, unknown>;
type StrategyClass = ClassMethodsHost &
  typeof ClassMethods & { new (app: unknown, ...args: unknown[]): StrategyInstance };

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface StrategyInstance extends StrategyHost {}

export function strategyClass(): StrategyClass {
  class C {
    declare app: unknown;
    declare env: Env;
    declare options: Options;
    declare response: unknown;

    /** @inlinedFrom OmniAuth::Strategy#initialize omniauth/v2.4.2/lib/omniauth/strategy.rb:50-68 */
    constructor(app: unknown, ...args: unknown[]) {
      const block =
        typeof args.at(-1) === "function" ? (args.pop() as (o: Options) => unknown) : null;
      const klass = this.constructor as StrategyClass;
      this.app = app;
      this.env = null!;
      this.options = klass.defaultOptions().dup();

      if (isPlainHash(args.at(-1)) || args.at(-1) instanceof Hash)
        this.options.deepMergeBang(args.pop());
      if (!rtest(this.options.get("name"))) {
        this.options.set(
          "name",
          rbModToS(klass as never)
            .split("::")
            .at(-1)!
            .toLowerCase(),
        );
      }

      for (const arg of klass.args()!) {
        if (args.length === 0) break;

        this.options.set(arg, args.shift());
      }

      if (args.length !== 0)
        throw new ArgumentError(`Received wrong number of arguments. ${rbInspect(args)}`);

      if (block != null) block(this.options);
    }
  }
  include(C, Strategy);
  return C as unknown as StrategyClass;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ExampleStrategy extends StrategyInstance {}

export class ExampleStrategy {
  declare static option: (name: string, value?: unknown) => unknown;
  lastEnv: Env | null = null;
  /** @internal */
  _fail: unknown;

  /** @inlinedFrom OmniAuth::Strategy#initialize omniauth/v2.4.2/lib/omniauth/strategy.rb:50-68 */
  constructor(app: unknown, ...args: unknown[]) {
    const block =
      typeof args.at(-1) === "function" ? (args.pop() as (o: Options) => unknown) : null;
    const klass = this.constructor as unknown as StrategyClass;
    this.app = app;
    this.env = null!;
    this.options = klass.defaultOptions().dup();

    if (isPlainHash(args.at(-1)) || args.at(-1) instanceof Hash)
      this.options.deepMergeBang(args.pop());
    if (!rtest(this.options.get("name"))) {
      this.options.set(
        "name",
        rbModToS(klass as never)
          .split("::")
          .at(-1)!
          .toLowerCase(),
      );
    }

    for (const arg of klass.args()!) {
      if (args.length === 0) break;

      this.options.set(arg, args.shift());
    }

    if (args.length !== 0)
      throw new ArgumentError(`Received wrong number of arguments. ${rbInspect(args)}`);

    if (block != null) block(this.options);
    this._fail = null;
  }

  call(env: Env): Promise<unknown> {
    return rtest(this.options.get("dup"))
      ? (rbCallSuper(this, ExampleStrategy.prototype.call, env) as Promise<unknown>)
      : this.callBang(env);
  }

  async requestPhase(): Promise<unknown> {
    const mutate = this.options.get("mutateOnRequest");
    if (mutate != null) await rbProcCall(mutate, this.options);
    if (rtest(this.options.get("failure"))) {
      this._fail = await this.failBang(
        this.options.get("failure") as string,
        this.options.get("failureException"),
      );
    }
    this.lastEnv = this.env;
    if (rtest(this._fail)) return this._fail;

    throw new RuntimeError("Request Phase");
  }

  async callbackPhase(): Promise<unknown> {
    const mutate = this.options.get("mutateOnCallback");
    if (mutate != null) await rbProcCall(mutate, this.options);
    if (rtest(this.options.get("failure"))) {
      this._fail = await this.failBang(
        this.options.get("failure") as string,
        this.options.get("failureException"),
      );
    }
    this.lastEnv = this.env;
    if (rtest(this._fail)) return this._fail;

    throw new RuntimeError("Callback Phase");
  }
}

include(ExampleStrategy, Strategy);
ExampleStrategy.option("name", "test");
