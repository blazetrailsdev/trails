import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { Backend } from "@blazetrails/state-machines-audit-trail";
import { fixtures } from "../../activerecord/test/support/use-fixtures.js";
import {
  ARModel,
  ARModelStateTransition,
  AuditTrailTestSchema,
  SomeModule,
} from "./helpers/active-record.js";

describe("overlapping saves of one record", () => {
  fixtures({}, { useTransactionalTests: false });

  beforeAll(() => AuditTrailTestSchema.createBang());
  afterEach(() => AuditTrailTestSchema.clear());
  afterAll(() => AuditTrailTestSchema.dropBang());

  const rows = (target: any): Promise<unknown[]> =>
    ARModelStateTransition.where({ ar_model_id: target.id })
      .order("id")
      .pluck("event", "from", "to");

  it("write one row for each transition", async () => {
    const target: any = await ARModel.createBang();
    await target.start(false);
    await target.stop(false);
    await Promise.all([target.save(), target.save()]);

    expect(await rows(target)).toEqual([
      [null, null, "waiting"],
      ["start", "waiting", "started"],
      ["stop", "started", "stopped"],
    ]);
    expect((await ARModel.find(target.id)).state).toEqual("stopped");
  });

  it("write one row for each of two events fired together", async () => {
    const target: any = await ARModel.createBang();
    const results = await Promise.all([target.start(), target.start()]);

    expect(await rows(target)).toEqual([
      [null, null, "waiting"],
      ...results.filter(Boolean).map(() => ["start", "waiting", "started"]),
    ]);
  });
});

describe("the default transition class", () => {
  it("is named without being loaded", () => {
    const { transitionClass } = ARModel.stateMachines.get("state").backend() as Backend;
    expect(transitionClass).toEqual("ARModelStateTransition");
    expect(SomeModule.ARModel.stateMachines.get("state").backend().transitionClass).toEqual(
      "SomeModule::ARModelStateTransition",
    );
  });
});
