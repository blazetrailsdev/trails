import { assertNothingRaised } from "@blazetrails/activesupport/testing/assertions";
import { beforeEach, describe, it } from "vitest";
import { ConnectionNotEstablished } from "@blazetrails/activerecord";
import { Machine } from "@blazetrails/state-machines";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithoutDatabaseTest", () => {
  let model: any;

  beforeEach(async () => {
    model = await newModel(false, (klass: any) => {
      Object.defineProperties(klass, {
        connection: {
          get() {
            throw new ConnectionNotEstablished();
          },
        },
        isConnected: { value: () => false },
      });
    });
  });

  it("should allow machine creation", async () => {
    await assertNothingRaised(() => new Machine(model));
  });
});
