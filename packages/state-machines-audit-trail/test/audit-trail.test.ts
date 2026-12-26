import { describe, expect, it } from "vitest";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { StateMachines } from "@blazetrails/state-machines";
import "@blazetrails/state-machines-audit-trail";
import { TransitionAuditing } from "@blazetrails/state-machines-audit-trail/audit-trail/transition-auditing";

describe("AuditTrailTest", () => {
  it("should include auditing module into state machines machine", () => {
    expect(rbModAncestors(StateMachines.Machine)).toContain(TransitionAuditing);
  });
});
