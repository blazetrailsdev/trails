import { defineModule } from "@blazetrails/ruby-compat/include";
import { Dalli, NetworkError, RingError } from "./dalli.js";
import type { Ring } from "./ring.js";
import type { Base } from "./protocol/base.js";

export interface KeyGroupingHost {
  /** @internal */
  _ring: Ring;
  /** @internal */
  _unrouted: string[] | null;
  /** @internal */
  _unroutedOnFirstAttempt: readonly string[] | null | undefined;
  checkUnroutedBang(unrouted: string[] | null): unknown;
}

const NO_KEYS: readonly string[] = Object.freeze([]);

/** @internal */
async function groupsForKeys(
  this: KeyGroupingHost,
  keys: string[],
  action: string,
): Promise<Map<Base | null, string[]>> {
  const groups = await this._ring.keysGroupedByServer(keys);
  const unrouted = groups.get(null) ?? null;
  groups.delete(null);
  this._unrouted = unrouted;
  if (!this._ring.isFailover()) this.checkUnroutedBang(unrouted);
  if (unrouted) {
    Dalli.logger().debug(
      `unable to ${action} ${unrouted.length} keys because no matching server was found`,
    );
  }
  return groups;
}

/** @internal */
function raiseForUnroutedBang(this: KeyGroupingHost, verb: string): void {
  if (!this._unrouted) return;

  throw new RingError(
    `No server available for ${this._unrouted.length} keys, which were not ${verb}`,
  );
}

/** @internal */
function checkUnroutedBang(
  this: KeyGroupingHost,
  unrouted: string[] | null,
): readonly string[] | undefined {
  if (!this._unroutedOnFirstAttempt) {
    return (this._unroutedOnFirstAttempt = unrouted || NO_KEYS);
  }
  if (!unrouted) return;

  const lost = unrouted.filter((key) => !this._unroutedOnFirstAttempt!.includes(key));
  if (lost.length === 0) return;

  throw new NetworkError(
    `${lost.length} keys had a server that failed during this request ` +
      "and is still unreachable after retrying",
  );
}

export const KeyGrouping = defineModule(
  { groupsForKeys, raiseForUnroutedBang, checkUnroutedBang },
  {},
  {},
);

Dalli.KeyGrouping = KeyGrouping;
