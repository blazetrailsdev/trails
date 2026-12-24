import { deepDup, IsolatedExecutionState } from "@blazetrails/activesupport";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { rbModName, rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import type { Base } from "@blazetrails/activerecord";
import { InvalidOption } from "./errors.js";
import { PaperTrail } from "./namespaces.js";

/** @noRailsEquivalent PERMANENT */
export interface RequestOptions {
  enabled?: boolean;
  whodunnit?: unknown;
  controllerInfo?: Record<string, unknown> | null;
  [enabledFor: `enabledFor${string}`]: boolean;
}

type Store = Record<string, unknown>;

export const Request = {
  set controllerInfo(value: Record<string, unknown> | null) {
    store().controllerInfo = value;
  },

  get controllerInfo(): Record<string, unknown> | null {
    return (store().controllerInfo ?? null) as Record<string, unknown> | null;
  },

  disableModel(modelClass: typeof Base): void {
    this.enabledForModel(modelClass, false);
  },

  enableModel(modelClass: typeof Base): void {
    this.enabledForModel(modelClass, true);
  },

  set enabled(value: boolean) {
    store().enabled = value;
  },

  get enabled(): boolean {
    return this.isEnabled();
  },

  isEnabled(): boolean {
    return !!store().enabled;
  },

  enabledForModel(model: typeof Base, value: boolean): void {
    store()[`enabledFor${rbModName(model)}`] = value;
  },

  isEnabledForModel(model: typeof Base): boolean {
    return (
      isModuleIncluded(model, PaperTrail.Model.InstanceMethods) &&
      !!fetch(store(), `enabledFor${rbModName(model)}`, true)
    );
  },

  /** @inventedArm fork — PERMANENT */
  with<T>(options: RequestOptions, block?: () => T): T | undefined {
    let before: Store | null = null;
    try {
      if (block === undefined) return;
      validatePublicOptions(options);
      before = toH();
      const current = store();
      return IsolatedExecutionState.fork("paper_trail", () => {
        merge(current);
        merge(options);
        return block();
      });
    } finally {
      set(before);
    }
  },

  set whodunnit(value: unknown) {
    store().whodunnit = value;
  },

  get whodunnit(): unknown {
    const who = store().whodunnit ?? null;
    return rbObjRespondTo(who, "call") ? rbProcCall(who) : who;
  },
};

/** @internal */
function merge(options: RequestOptions | Store | null): void {
  for (const [k, v] of Object.entries(options ?? {})) {
    store()[k] = v;
  }
}

/** @internal */
function set(options: Store | null): void {
  for (const k of Object.keys(store())) delete store()[k];
  merge(options);
}

/** @internal */
function store(): Store {
  if (!IsolatedExecutionState.isKey("paper_trail")) {
    IsolatedExecutionState.set("paper_trail", { enabled: true });
  }
  return IsolatedExecutionState.get<Store>("paper_trail")!;
}

/** @internal */
function toH(): Store {
  return deepDup(store());
}

/** @internal */
function validatePublicOptions(options: RequestOptions): void {
  for (const k of Object.keys(options)) {
    switch (true) {
      case k === "controllerInfo":
      case /enabledFor/.test(k):
      case k === "enabled":
      case k === "whodunnit":
        continue;
      default:
        throw new InvalidOption(`Invalid option: ${k}`);
    }
  }
}
