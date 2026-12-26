import { describe, expect, it } from "vitest";
import { Backend } from "@blazetrails/state-machines-audit-trail";
import { ARModel, ARModelWithContextStateTransition } from "../helpers/active-record.js";

class TransitionStub {
  constructor(
    readonly namespace: string | null,
    readonly from: string | null,
    readonly to: string,
    readonly event: string | null,
    readonly machine: null,
  ) {}
}

describe("BackendTest", () => {
  it("log removes all nil attributes from fields", async () => {
    const backend: any = new Backend(ARModelWithContextStateTransition, ARModel, {});
    let captured: unknown[] | null = null;
    backend.persist = (object: unknown, fields: unknown) => {
      captured = [object, fields];
    };

    const transition = new TransitionStub("foo", null, "waiting", null, null);

    await backend.log(ARModel, transition);

    expect(captured).not.toBeNull();

    const [object, fields] = captured!;

    expect(object).toEqual(ARModel);
    expect(fields).toEqual({ namespace: "foo", to: "waiting" });
  });
});
