import type { Base, CollectionProxy } from "@blazetrails/activerecord";
import { extend, included, isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { Error } from "./errors.js";
import { ModelConfig, type PaperTrailOptions } from "./model-config.js";
import { PaperTrail } from "./namespaces.js";
import { RecordTrail } from "./record-trail.js";
import type { VersionClass, VersionRecord } from "./version-concern.js";

export const ClassMethods = {
  hasPaperTrail(this: typeof Base, options: PaperTrailOptions = {}): void {
    if (isModuleIncluded(this, InstanceMethods)) {
      throw new Error("has_paper_trail must be called only once");
    }

    const defaults = PaperTrail.config().hasPaperTrailDefaults;
    this.paperTrail.setup({ ...defaults, ...options });
  },

  get paperTrail(): ModelConfig {
    return new ModelConfig(this as unknown as typeof Base);
  },
};

export const InstanceMethods = {
  get paperTrail(): RecordTrail {
    return new RecordTrail(this as unknown as Base);
  },
};

declare module "@blazetrails/activerecord/base.js" {
  namespace Base {
    const hasPaperTrail: typeof ClassMethods.hasPaperTrail;
    const paperTrail: ModelConfig;
    let paperTrailOptions: PaperTrailOptions | undefined;
    let versionClassName: string;
    let versionsAssociationName: string;
    let versionAssociationName: string;
  }
}

/** @noRailsEquivalent PERMANENT */
export type VersionsProxy = CollectionProxy<VersionRecord> &
  VersionClass & { readonly [index: number]: VersionRecord | undefined };

/** @noRailsEquivalent PERMANENT */
export interface PaperTrailInstance {
  readonly paperTrail: RecordTrail;
  paperTrailOptions: PaperTrailOptions;
  paperTrailEvent: string | null;
}

/** @noRailsEquivalent PERMANENT */
export interface PaperTrailModel extends PaperTrailInstance {
  version: VersionRecord | null;
  versions: VersionsProxy;
}

export const Model = { ClassMethods, InstanceMethods };

Object.defineProperty(Model, included, {
  value(base: object): void {
    extend(base, ClassMethods);
  },
});

PaperTrail.Model = Model;
