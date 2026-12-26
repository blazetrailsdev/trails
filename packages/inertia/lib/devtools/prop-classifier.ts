import { isPresent } from "@blazetrails/activesupport";
import { AlwaysProp } from "../always-prop.js";
import { BaseProp } from "../base-prop.js";
import { DeferProp } from "../defer-prop.js";
import { LazyProp } from "../lazy-prop.js";
import { MergeProp } from "../merge-prop.js";
import { OnceProp } from "../once-prop.js";
import { OptionalProp } from "../optional-prop.js";
import type { AnyProp } from "../props-resolver.js";
import { ScrollProp } from "../scroll-prop.js";

export interface Badges {
  inertiaType: string | null;
  deferGroup?: string | null;
  once?: unknown;
  live?: unknown;
  mergeDirection?: "prepend" | "append" | null;
  deepMerge?: boolean;
}

export class PropClassifier {
  /** @internal */
  private _deferredRequest: boolean;

  constructor({ deferredRequest }: { deferredRequest: boolean }) {
    this._deferredRequest = deferredRequest;
  }

  classify(prop: AnyProp): Badges {
    if (!(prop instanceof BaseProp)) return { inertiaType: null };

    return {
      inertiaType: this.inertiaType(prop),
      deferGroup: this.deferGroup(prop),
      once: prop.isOnce?.(),
      live: prop.isLive?.(),
      mergeDirection: this.mergeDirection(prop),
      deepMerge: this.isDeepMerge(prop),
    };
  }

  /** @internal */
  private inertiaType(prop: AnyProp): string | null {
    if (prop instanceof AlwaysProp) return "always";
    else if (prop instanceof DeferProp) return !this.isReloadedByHand(prop) ? "defer" : null;
    else if (prop instanceof ScrollProp) return "scroll";
    else if (prop instanceof OptionalProp || prop instanceof LazyProp) return "optional";
    else if (prop instanceof MergeProp) return "merge";
    else if (prop instanceof OnceProp) return "once";
    return null;
  }

  /** @internal */
  private deferGroup(prop: AnyProp): string | null {
    if (!prop.isDeferred?.()) return null;
    if (this.isReloadedByHand(prop)) return null;

    return prop.group!;
  }

  /** @internal */
  private isReloadedByHand(prop: AnyProp): boolean {
    return prop instanceof DeferProp && !this._deferredRequest;
  }

  /** @internal */
  private isDeepMerge(prop: AnyProp): boolean {
    if (!prop.isMerge?.()) return false;

    return !!prop.isDeepMerge!() || isPresent(prop.matchOn);
  }

  /** @internal */
  private mergeDirection(prop: AnyProp): "prepend" | "append" | null {
    if (!prop.isMerge?.()) return null;

    const prepend =
      prop.isPrependsAtRoot!() ||
      (prop.prependsAtPaths!.length > 0 && prop.appendsAtPaths!.length === 0);
    return prepend ? "prepend" : "append";
  }
}
