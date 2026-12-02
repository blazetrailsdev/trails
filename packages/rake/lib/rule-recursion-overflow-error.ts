import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class RuleRecursionOverflowError extends StandardError {
  private _targets: string[];

  constructor(...args: [message?: string]) {
    super(...args);
    this._targets = [];
  }

  addTarget(target: string): void {
    this._targets.push(target);
  }

  override get message(): string {
    return super.message + ": [" + [...this._targets].reverse().join(" => ") + "]";
  }
}
