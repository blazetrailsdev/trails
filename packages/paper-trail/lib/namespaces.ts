import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Deprecation } from "@blazetrails/activesupport";
import type { Gem } from "@blazetrails/ruby-compat/gem";

/** @noRailsEquivalent PERMANENT */
export interface PaperTrailNamespace {
  name: string;
  enabled: boolean;
  serializer: import("./config.js").Serializer;
  isEnabled(): boolean;
  gemVersion(): InstanceType<typeof Gem.Version>;
  request(): typeof import("./request.js").Request;
  request<T>(options: import("./request.js").RequestOptions | null | undefined, block: () => T): T;
  request(options: import("./request.js").RequestOptions): undefined;
  config(block?: (config: import("./config.js").Config) => void): import("./config.js").Config;
  deprecator(): Deprecation;
  Model: typeof import("./has-paper-trail.js").Model;
  Reifier: typeof import("./reifier.js").Reifier;
  Version: typeof import("./frameworks/active-record/models/paper-trail/version.js").Version;
}

export const PaperTrail = { name: "PaperTrail" } as PaperTrailNamespace;
constSet(TopLevel, "PaperTrail", PaperTrail);
