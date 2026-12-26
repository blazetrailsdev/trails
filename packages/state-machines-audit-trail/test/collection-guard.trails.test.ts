import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { Transition } from "@blazetrails/state-machines/transition";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Journal } from "@blazetrails/state-machines-audit-trail";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { fixtures } from "../../activerecord/test/support/use-fixtures.js";
import { ARModel, AuditTrailTestSchema } from "./helpers/active-record.js";

describe("a collection that is left early", () => {
  fixtures({}, { useTransactionalTests: false });

  beforeAll(() => AuditTrailTestSchema.createBang());
  afterEach(async () => {
    vi.restoreAllMocks();
    await AuditTrailTestSchema.clear();
  });
  afterAll(() => AuditTrailTestSchema.dropBang());

  async function perform(block: () => unknown) {
    const target: any = await ARModel.createBang();
    const forget = vi.spyOn(Journal.prototype, "forget");
    const machine = (ARModel as any).stateMachine("state");
    const transition = new Transition(target, machine, "start", "waiting", "started");
    const collection = new TransitionCollection([transition], { useTransactions: false });
    return { forget, result: () => collection.perform(block as never) };
  }

  it("forgets its transitions on an error", async () => {
    const { forget, result } = await perform(() => {
      throw new Error("boom");
    });
    await expect(result()).rejects.toThrow("boom");
    expect(forget).toHaveBeenCalledTimes(1);
  });

  it("keeps them on a throw", async () => {
    const { forget, result } = await perform(() => kernelThrow(":out", "left"));
    expect(await kernelCatch(":out", result)).toEqual("left");
    expect(forget).not.toHaveBeenCalled();
  });
});
