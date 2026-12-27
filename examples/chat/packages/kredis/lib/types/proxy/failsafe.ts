import { BaseError } from "@blazetrails/redis";
import { classModule } from "@blazetrails/ruby-compat/include";

export class Failsafe {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @internal */
  declare _failSafeSuppressed: boolean | null | undefined;

  async failsafe<T>(block: () => T | Promise<T>): Promise<T | null> {
    try {
      return await block();
    } catch (error) {
      if (!(error instanceof BaseError)) throw error;
      if (this.isFailSafeSuppressed()) throw error;
      return null;
    }
  }

  async suppressFailsafeWith<T, R = null>(
    { returning = null as R }: { returning?: R },
    block: () => T | Promise<T>,
  ): Promise<T | R> {
    const oldFailSafeSuppressed = this._failSafeSuppressed;
    this._failSafeSuppressed = true;
    try {
      return await block();
    } catch (error) {
      if (!(error instanceof BaseError)) throw error;
      return returning;
    } finally {
      this._failSafeSuppressed = oldFailSafeSuppressed;
    }
  }

  /** @internal */
  isFailSafeSuppressed(): boolean {
    return this._failSafeSuppressed ?? false;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Failsafe, null, "Kredis::Types::Proxy::Failsafe"]]);
