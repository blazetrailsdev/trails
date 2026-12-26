import type { FlashHash, FlashNow } from "@blazetrails/actionpack";
import { isPlainObject } from "@blazetrails/activesupport";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";

export const INERTIA_KEY = "inertia";

type Flash = FlashHash & { inertiaNowKeys(): Set<string> };

export class InertiaFlashScope {
  /** @internal */
  private _flash: Flash;
  /** @internal */
  private _now: boolean;

  constructor(flashOrNow: FlashHash | FlashNow) {
    if (rbObjRespondTo(flashOrNow, "flash")) {
      this._flash = (flashOrNow as FlashNow).flash;
      this._now = true;
    } else {
      this._flash = flashOrNow as Flash;
      this._now = false;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  set(key: string, value: unknown): unknown {
    if (this._flash.get(INERTIA_KEY) == null) this._flash.set(INERTIA_KEY, {});
    (this._flash.get(INERTIA_KEY) as Record<string, unknown>)[key] = value;
    if (this._now) this._flash.inertiaNowKeys().add(key);
    return value;
  }

  /** @noRailsEquivalent PERMANENT */
  get(key: string): unknown {
    return (this._flash.get(INERTIA_KEY) as Record<string, unknown> | null | undefined)?.[key];
  }

  toHash(): Record<string, unknown> {
    return { ...(this._flash.get(INERTIA_KEY) as Record<string, unknown> | null | undefined) };
  }

  toH(): Record<string, unknown> {
    return this.toHash();
  }
}

interface FlashExtensionHost {
  _inertia?: InertiaFlashScope;
  _inertiaNowKeys?: Set<string>;
}

export const FlashExtension = {
  INERTIA_KEY,
  InertiaFlashScope,

  get inertia(): InertiaFlashScope {
    const self = this as unknown as FlashExtensionHost & FlashHash;
    return (self._inertia ??= new InertiaFlashScope(self));
  },

  inertiaNowKeys(this: FlashExtensionHost): Set<string> {
    return (this._inertiaNowKeys ??= new Set());
  },

  keep(this: FlashExtensionHost, key: string | null = null): unknown {
    if (key == null || String(key) === INERTIA_KEY) this._inertiaNowKeys?.clear();
    return rbCallSuper(this, FlashExtension.keep, key);
  },

  toSessionValue(this: FlashExtensionHost & FlashHash): unknown {
    const inertiaHash = this.get(INERTIA_KEY);
    if (
      isPlainObject(inertiaHash) &&
      this._inertiaNowKeys != null &&
      this._inertiaNowKeys.size > 0
    ) {
      for (const k of this._inertiaNowKeys) delete inertiaHash[k];
      if (Object.keys(inertiaHash).length === 0) this.delete(INERTIA_KEY);
    }

    return rbCallSuper(this, FlashExtension.toSessionValue);
  },
};

declare module "@blazetrails/actionpack" {
  interface FlashHash {
    readonly inertia: InertiaFlashScope;
    inertiaNowKeys(): Set<string>;
  }
  interface FlashNow {
    readonly inertia: InertiaFlashScope;
    inertiaNowKeys(): Set<string>;
  }
}
