import { assertNothingRaised } from "@blazetrails/activesupport/testing/assertions";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { DirectStateAssignment } from "@blazetrails/state-machines-activerecord";
import { captureStderr, restoreStderr } from "./support/stderr.js";
import { assertRaises } from "./support/assertions.js";
import { addColumn, createTable, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithSchemaDefaultInitialStateTest", () => {
  let stderrIO: any;

  beforeEach(() => {
    stderrIO = captureStderr();
  });

  afterEach(() => {
    restoreStderr();
  });

  it("should use string column default as initial state", async () => {
    const model: any = await modelWithColumn("string", { default: "active", null: false });
    model.stateMachine("status", (m: any) => {
      m.state("active", "inactive");
    });
    expect(new model().status).toEqual("active");
  });

  it("should be in the default state", async () => {
    const model: any = await modelWithColumn("string", { default: "active", null: false });
    model.stateMachine("status", (m: any) => {
      m.state("active", "inactive");
      m.event("deactivate", (event: any) => {
        event.transition({ active: "inactive" });
      });
    });
    const record: any = new model();
    expect(record.isStatus("active")).toBeTruthy();
    expect(await record.canDeactivate()).toBeTruthy();
    expect(await record.deactivate()).toBeTruthy();
    expect((await record.reload()).status).toEqual("inactive");
  });

  it("should not warn about conflicting defaults", async () => {
    const model: any = await modelWithColumn("string", { default: "active", null: false });
    model.stateMachine("status", (m: any) => {
      m.state("active", "inactive");
    });
    expect(stderrIO.string()).not.toMatch(/have defined a different default/);
  });

  it("should prefer explicit initial state", async () => {
    const model: any = await modelWithColumn("string", { default: "active", null: false });
    model.stateMachine("status", { initial: "inactive" }, (m: any) => {
      m.state("active");
    });
    expect(new model().status).toEqual("inactive");
  });

  it("should apply dynamic initial state over column default", async () => {
    const model: any = await modelWithColumn("string", { default: "active", null: false });
    model.stateMachine(
      "status",
      {
        initial: (_record: any) => {
          return "inactive";
        },
      },
      (m: any) => {
        m.state("active", "inactive");
      },
    );
    expect(new model().status).toEqual("inactive");
    expect(stderrIO.string()).toMatch(/have defined a different default for "status"/);
  });

  it("should evaluate dynamic initial state from given attributes", async () => {
    const model: any = await modelWithColumn("string", { default: "active", null: false });
    model.attribute("priority", "string");
    model.stateMachine(
      "status",
      {
        initial: (record: any) => {
          if (record.priority === "high") {
            return "active";
          } else {
            return "inactive";
          }
        },
      },
      (m: any) => {
        m.state("active", "inactive");
      },
    );
    expect(new model({ priority: "high" }).status).toEqual("active");
    expect(new model({ priority: "low" }).status).toEqual("inactive");
  });

  it("should keep given state over dynamic initial state", async () => {
    const model: any = await modelWithColumn("string", { default: "active", null: false });
    model.stateMachine(
      "status",
      {
        initial: (_record: any) => {
          return "inactive";
        },
      },
      (m: any) => {
        m.state("active", "inactive");
      },
    );
    expect(new model({ status: "active" }).status).toEqual("active");
    expect(
      new model({}, (record: any) => {
        record.status = "active";
      }).status,
    ).toEqual("active");
  });

  it("should refuse given state other than dynamic initial state when denied", async () => {
    const model: any = await modelWithColumn("string", { default: "active", null: false });
    model.stateMachine(
      "status",
      {
        initial: (_record: any) => {
          return "inactive";
        },
        directAssignment: "deny",
      },
      (m: any) => {
        m.state("active", "inactive");
      },
    );
    expect(new model().status).toEqual("inactive");
    await assertRaises(DirectStateAssignment, () => new model({ status: "active" }));
  });

  it("should refuse explicitly assigned non initial state", async () => {
    const model: any = await modelWithColumn("string", { default: "active", null: false });
    model.stateMachine("status", { directAssignment: "deny" }, (m: any) => {
      m.state("active", "inactive");
    });
    expect(new model({ status: "active" }).status).toEqual("active");
    await assertRaises(DirectStateAssignment, () => new model({ status: "inactive" }));
  });

  it("should ignore default that is not a defined state", async () => {
    const model: any = await modelWithColumn("string", { default: "bogus" });
    model.stateMachine("status", (m: any) => {
      m.state("active", "inactive");
    });
    expect(new model().status).toBeNull();
  });

  it("should warn when default is not a defined state", async () => {
    const model: any = await modelWithColumn("string", { default: "bogus" });
    model.stateMachine("status", (m: any) => {
      m.state("active", "inactive");
    });
    expect(stderrIO.string()).toMatch(/have defined a different default for "status"/);
  });

  it("should keep nil initial state without column default", async () => {
    const model: any = await modelWithColumn("string");
    model.stateMachine("status", (m: any) => {
      m.state("active", "inactive");
    });
    expect(new model().status).toBeNull();
  });

  it("should read default lazily when table is created after definition", async () => {
    const model: any = await newModel(false);
    await Base.withConnection((connection) =>
      connection.dropTable(model.tableName, { ifExists: true }),
    );
    await assertNothingRaised(() =>
      model.stateMachine("status", (m: any) => {
        m.state("active", "inactive");
      }),
    );
    await createTable(model.tableName, (t: any) =>
      t.string("status", { default: "active", null: false }),
    );
    await model.resetColumnInformation();
    await model.loadSchema();
    expect(new model().status).toEqual("active");
  });

  it("should use explicit integer value column default", async () => {
    const model: any = await modelWithColumn("integer", { default: 1, null: false });
    model.stateMachine("status", (m: any) => {
      m.state("active", { value: 1 });
      m.state("inactive", { value: 2 });
    });
    const record: any = new model();
    expect(record.status).toEqual(1);
    expect(record.isStatus("active")).toBeTruthy();
  });

  it("should use auto indexed integer column default", async () => {
    const model: any = await modelWithColumn("integer", { default: 1, null: false });
    model.stateMachine("status", (m: any) => {
      m.state("inactive", "active");
    });
    const record: any = new model();
    expect(record.status).toEqual("active");
    expect(stderrIO.string()).not.toMatch(/have defined a different default/);
  });

  it("should use aliased column default", async () => {
    const model: any = await modelWithColumn("string", { default: "active", null: false });
    model.aliasAttribute("condition", "status");
    model.stateMachine("status", { attribute: "condition" }, (m: any) => {
      m.state("active", "inactive");
    });
    expect(new model().condition).toEqual("active");
    expect(stderrIO.string()).not.toMatch(/have defined a different default/);
  });

  it("should use attributes api default", async () => {
    const model: any = await newModel((klass: any) => {
      klass.attribute("status", "string", { default: "active" });
    });
    model.stateMachine("status", (m: any) => {
      m.state("active", "inactive");
    });
    expect(new model().status).toEqual("active");
  });
  async function modelWithColumn(type: string, options: object = {}) {
    return await newModel(async (klass: any) => {
      await addColumn(klass, "status", type, options);
    });
  }
});
