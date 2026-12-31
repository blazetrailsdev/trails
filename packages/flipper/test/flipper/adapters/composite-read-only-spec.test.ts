import { describe, expect, it } from "vitest";
import { DualWrite } from "../../../lib/adapters/dual-write.js";
import { Failover } from "../../../lib/adapters/failover.js";
import { ReadOnly } from "../../../lib/adapters/read-only.js";
import { Flipper } from "../../../lib/flipper.js";

describe("Composite adapter read-only status", () => {
  const memory = () => new Flipper.Adapters.Memory();

  const readOnly = () => new ReadOnly(memory());

  it("keeps a writable dual-write stack writable", () => {
    expect(new DualWrite(memory(), memory()).isReadOnly()).toBe(false);
  });

  it("reports a read-only local dual-write adapter", () => {
    expect(new DualWrite(readOnly(), memory()).isReadOnly()).toBe(true);
  });

  it("reports a read-only remote dual-write adapter", () => {
    expect(new DualWrite(memory(), readOnly()).isReadOnly()).toBe(true);
  });

  it("reports a read-only failover primary even with a writable secondary", () => {
    expect(new Failover(readOnly(), memory()).isReadOnly()).toBe(true);
  });

  it("keeps a writable failover primary writable when the secondary only serves reads", () => {
    expect(new Failover(memory(), readOnly()).isReadOnly()).toBe(false);
  });

  it("reports a read-only secondary when failover dual writes are enabled", () => {
    const adapter = new Failover(memory(), readOnly(), { dualWrite: true });
    expect(adapter.isReadOnly()).toBe(true);
  });
});
