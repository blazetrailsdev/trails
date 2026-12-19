import { Builder as RackBuilder } from "@blazetrails/rack";
import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { isPlainHash, rbInspect, rbProcCall, TopLevel } from "@blazetrails/ruby-compat/object";
import { rbConstGet } from "@blazetrails/ruby-compat/variable";
import { OmniAuth, type Configuration } from "./omniauth.js";
import "./strategies/developer.js";

type Env = Record<string, unknown>;
type Block = (...args: never[]) => unknown;

export class Builder extends RackBuilder {
  /** @internal */
  _builtApp?: ReturnType<RackBuilder["toApp"]>;

  onFailure(block: Block): void {
    TopLevel.OmniAuth!.config().setOnFailure(block);
  }

  beforeOptionsPhase(block: Block): void {
    TopLevel.OmniAuth!.config().setBeforeOptionsPhase(block);
  }

  beforeRequestPhase(block: Block): void {
    TopLevel.OmniAuth!.config().setBeforeRequestPhase(block);
  }

  afterRequestPhase(block: Block): void {
    TopLevel.OmniAuth!.config().setAfterRequestPhase(block);
  }

  beforeCallbackPhase(block: Block): void {
    TopLevel.OmniAuth!.config().setBeforeCallbackPhase(block);
  }

  configure<T>(block: (config: Configuration) => T): T {
    return TopLevel.OmniAuth!.configure(block);
  }

  override options(
    options: Record<string, unknown> | null | false = false,
  ): Record<string, unknown> {
    switch (options) {
      case false:
        return (this._options ??= {});
      default:
        return (this._options = options!);
    }
  }

  provider(klass: unknown, ...args: unknown[]): null {
    const block = rbBlockGivenP(args.at(-1)) ? (args.pop() as Block) : null;
    const opts = isPlainHash(args.at(-1)) ? (args.pop() as Record<string, unknown>) : {};
    let middleware: unknown;
    if (typeof klass === "function") {
      middleware = klass;
    } else {
      try {
        middleware = rbConstGet(
          TopLevel.OmniAuth!.Strategies,
          TopLevel.OmniAuth!.Utils.camelize(klass as string),
          true,
          false,
        );
      } catch (e) {
        if (!(e instanceof NameError)) throw e;
        throw new LoadError(
          `Could not find matching strategy for ${rbInspect(klass)}. You may need to install an additional gem (such as omniauth-${klass as string}).`,
        );
      }
    }

    return this.use(middleware, ...args, { ...this.options(), ...opts }, ...(block ? [block] : []));
  }

  override async call(env: Env): Promise<unknown> {
    return await rbProcCall((this._builtApp ??= this.toApp()), env);
  }
}

OmniAuth.Builder = Builder;
