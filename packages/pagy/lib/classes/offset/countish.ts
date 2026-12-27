import { EscapedValue } from "../../modules/abilities/linkable.js";
import { Offset } from "./offset.js";

export class Countish extends Offset {
  /** @internal */
  override composePageParam(page: unknown): unknown {
    let value = `${page != null && page !== false ? (page as number) : 1}+${this._count}`;
    if (this._options.epoch != null && this._options.epoch !== false) {
      value += `+${this._options.epoch as number}`;
    }
    return new EscapedValue(value);
  }
}

Offset.Countish = Countish;
