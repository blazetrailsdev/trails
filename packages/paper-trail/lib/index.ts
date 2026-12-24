import "./constants.generated.js";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import "./frameworks/active-record.js";

export { PaperTrail } from "./paper-trail.js";
export { VersionConcern, type VersionClass, type VersionRecord } from "./version-concern.js";
export { Version } from "./frameworks/active-record/models/paper-trail/version.js";
export type { PaperTrailOptions, PaperTrailRecord, VersionsOptions } from "./model-config.js";
export type { PaperTrailModel, VersionsProxy } from "./has-paper-trail.js";
export type { ReifyOptions } from "./reifier.js";
export type { RequestOptions } from "./request.js";
export type { Serializer } from "./config.js";

if (TopLevel.Trails !== undefined) await import("./frameworks/trails.js");
