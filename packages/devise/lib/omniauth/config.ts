import { OmniAuth as TopLevelOmniAuth } from "@blazetrails/omniauth";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { constDefined, constSet } from "@blazetrails/ruby-compat/include";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { isPlainHash, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbConstGet } from "@blazetrails/ruby-compat/variable";
import { Devise } from "../namespaces.js";

type StrategyClass = { defaultOptions(): Record<string, unknown> };

export class StrategyNotFound extends NameError {
  /** @internal */
  _strategy: string;

  constructor(strategy: string) {
    super(
      `Could not find a strategy with name \`${strategy}'. ` +
        "Please ensure it is required or explicitly set it using the :strategy_class option.",
    );
    this._strategy = strategy;
  }
}

export class Config {
  strategy: unknown;
  /** @internal */
  _args: unknown[];
  /** @internal */
  _options: Record<string, unknown>;
  /** @internal */
  _provider: unknown;
  /** @internal */
  _strategyName: unknown;
  /** @internal */
  _strategyClass: unknown;

  get args(): unknown[] {
    return this._args;
  }

  get options(): Record<string, unknown> {
    return this._options;
  }

  get provider(): unknown {
    return this._provider;
  }

  get strategyName(): unknown {
    return this._strategyName;
  }

  constructor(provider: unknown, args: unknown[]) {
    this._provider = provider;
    this._args = args;
    this._options = isPlainHash(this._args.at(-1))
      ? (this._args.at(-1) as Record<string, unknown>)
      : {};
    this.strategy = null;
    const name = this.options.name;
    this._strategyName = name != null && name !== false ? name : this._provider;
    this._strategyClass = hashDelete(this.options, "strategyClass");
  }

  strategyClass(): unknown {
    return (this._strategyClass ??= this.findStrategy() ?? this.autoloadStrategy());
  }

  findStrategy(): unknown {
    return (
      TopLevelOmniAuth.strategies().find(
        (strategyClass) =>
          new RegExp(`${TopLevelOmniAuth.Utils.camelize(String(this.strategyName))}$`).test(
            rbObjAsString(strategyClass),
          ) || (strategyClass as StrategyClass).defaultOptions().name === this.strategyName,
      ) ?? null
    );
  }

  autoloadStrategy(): unknown {
    const name = TopLevelOmniAuth.Utils.camelize(String(this.provider));
    if (constDefined(TopLevelOmniAuth.Strategies, name)) {
      return rbConstGet(TopLevelOmniAuth.Strategies, name);
    } else {
      throw new StrategyNotFound(name);
    }
  }
}

Devise.OmniAuth ??= constSet(Devise, "OmniAuth", { name: "Devise::OmniAuth" }) as never;
constSet(Devise.OmniAuth, "Config", Config);
constSet(Devise.OmniAuth, "StrategyNotFound", StrategyNotFound);
