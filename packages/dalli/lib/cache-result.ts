import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dalli } from "./dalli.js";

export interface CacheResultHash {
  value?: unknown;
  cas?: unknown;
  miss?: boolean;
  stale?: boolean;
  wonRecache?: boolean;
  lostRecache?: boolean;
  hitBefore?: unknown;
  lastAccess?: unknown;
  ttlRemaining?: unknown;
}

export class CacheResult {
  readonly value: unknown;
  readonly cas: unknown;
  readonly hitBefore: unknown;
  readonly lastAccess: unknown;
  readonly ttlRemaining: unknown;
  /** @internal */
  private readonly _miss: boolean | undefined;
  /** @internal */
  private readonly _stale: boolean | undefined;
  /** @internal */
  private readonly _wonRecache: boolean | undefined;
  /** @internal */
  private readonly _lostRecache: boolean | undefined;

  constructor(hash: CacheResultHash) {
    this.value = hash.value ?? null;
    this.cas = hash.cas ?? null;
    this._miss = Object.hasOwn(hash, "miss") ? hash.miss : false;
    this._stale = Object.hasOwn(hash, "stale") ? hash.stale : false;
    this._wonRecache = Object.hasOwn(hash, "wonRecache") ? hash.wonRecache : false;
    this._lostRecache = Object.hasOwn(hash, "lostRecache") ? hash.lostRecache : false;
    this.hitBefore = hash.hitBefore ?? null;
    this.lastAccess = hash.lastAccess ?? null;
    this.ttlRemaining = hash.ttlRemaining ?? null;

    if (this._miss && this._stale) {
      throw new ArgumentError("a result cannot be both a miss and stale");
    }

    Object.freeze(this);
  }

  isMiss(): boolean | undefined {
    return this._miss;
  }

  isHit(): boolean {
    return !this._miss;
  }

  isStale(): boolean | undefined {
    return this._stale;
  }

  isWonRecache(): boolean | undefined {
    return this._wonRecache;
  }

  isLostRecache(): boolean | undefined {
    return this._lostRecache;
  }
}

Dalli.CacheResult = CacheResult;
