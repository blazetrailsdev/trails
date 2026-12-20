import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { isPlainHash, rbModToS, TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Devise } from "../namespaces.js";

type StrategyClass = (abstract new (...args: never) => unknown) & {
  defaultOptions(): { get(key: string): unknown };
};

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
  readonly args: unknown[];
  readonly options: Record<string, unknown>;
  readonly provider: string;
  readonly strategyName: string;
  /** @internal */
  _strategyClass: unknown;

  constructor(provider: string, args: unknown[]) {
    this.provider = provider;
    this.args = args;
    const last = this.args.at(-1);
    this.options = isPlainHash(last) ? last : {};
    this.strategy = null;
    const name = this.options["name"] as string | false | null | undefined;
    this.strategyName = name != null && name !== false ? name : this.provider;
    this._strategyClass = hashDelete(this.options, "strategyClass");
  }

  setStrategy(strategy: unknown): void {
    this.strategy = strategy;
  }

  strategyClass(): unknown {
    return (this._strategyClass ??= this.findStrategy() ?? this.autoloadStrategy());
  }

  findStrategy(): unknown {
    return (
      (TopLevel.OmniAuth!.strategies() as StrategyClass[]).find(
        (strategyClass) =>
          new RegExp(`${TopLevel.OmniAuth!.Utils.camelize(this.strategyName)}$`).test(
            rbModToS(strategyClass),
          ) || strategyClass.defaultOptions().get("name") === this.strategyName,
      ) ?? null
    );
  }

  autoloadStrategy(): unknown {
    const name = TopLevel.OmniAuth!.Utils.camelize(String(this.provider));
    if (constDefined(TopLevel.OmniAuth!.Strategies, name)) {
      return constGet(TopLevel.OmniAuth!.Strategies, name);
    } else {
      throw new StrategyNotFound(name);
    }
  }
}

Devise.OmniAuth!.StrategyNotFound = StrategyNotFound;
Devise.OmniAuth!.Config = Config;
