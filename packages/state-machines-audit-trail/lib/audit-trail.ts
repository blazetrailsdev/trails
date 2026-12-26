import { include, prepend } from "@blazetrails/ruby-compat/include";
import { StateMachines } from "@blazetrails/state-machines";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import "./audit-trail/backend/active-record.js";
import { CollectionGuard } from "./audit-trail/collection-guard.js";
import { TransitionAuditing } from "./audit-trail/transition-auditing.js";

export const AuditTrail = {
  setup(): void {
    include(StateMachines.Machine, TransitionAuditing);
    prepend(TransitionCollection, CollectionGuard);
  },
};

AuditTrail.setup();

export { RecordNotAudited } from "./audit-trail/backend/active-record.js";
export { Backend } from "./audit-trail/backend.js";
export { Journal } from "./audit-trail/journal.js";
export { VERSION } from "./audit-trail/version.js";
export type { AuditTrailOptions } from "./audit-trail/transition-auditing.js";

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => AuditTrail, null, "StateMachines::AuditTrail"]]);
