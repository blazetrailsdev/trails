import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { captureStderr, restoreStderr } from "./support/stderr.js";
import { addColumn, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithEnumPredicateConflictsTest", () => {
  let model: any;
  let stderrIO: any;

  beforeEach(async () => {
    stderrIO = captureStderr();
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "integer", { default: 0 });
      klass.enum("status", { pending: 0, processing: 1 });
    });
  });

  afterEach(() => {
    restoreStderr();
  });

  it("should not warn about enum predicates", () => {
    model.stateMachine("status", (m: any) => {
      m.state("pending", "processing");
    });
    expect(stderrIO.string()).not.toMatch(/is already defined/);
  });

  it("should warn about predicate conflicting with non enum method", () => {
    ((klass: any) => {
      klass.prototype.isArchived = function (this: any) {
        return false;
      };
    })(model);
    model.stateMachine("status", (m: any) => {
      m.state("pending", "archived");
    });
    expect(stderrIO.string()).toMatch(
      /^Instance method "isArchived" is already defined in .+, use generic helper instead/,
    );
    expect(stderrIO.string()).not.toMatch(/"isPending"/);
  });

  it("should warn about model predicate beside prefixed enum", async () => {
    const model: any = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "integer", { default: 0 });
      klass.enum("status", { pending: 0, processing: 1 }, { prefix: true });
    });
    ((klass: any) => {
      klass.prototype.isPending = function (this: any) {
        return false;
      };
    })(model);
    model.stateMachine("status", (m: any) => {
      m.state("pending", "processing");
    });
    expect(stderrIO.string()).toMatch(
      /^Instance method "isPending" is already defined in .+, use generic helper instead/,
    );
  });

  it("should warn about another enums predicate beside prefixed enum", async () => {
    const model: any = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "integer", { default: 0 });
      await addColumn(klass, "review", "integer", { default: 0 });
      klass.enum("status", { pending: 0, processing: 1 }, { prefix: true });
      klass.enum("review", { pending: 0, approved: 1 });
    });
    model.stateMachine("status", (m: any) => {
      m.state("pending", "processing");
    });
    expect(stderrIO.string()).toMatch(
      /^Instance method "isPending" is already defined in .+, use generic helper instead/,
    );
  });

  it("should not warn beside prefixed enum sharing a label", async () => {
    await assertSilentBesideEnumSharingALabel({ prefix: true });
  });

  it("should not warn beside suffixed enum sharing a label", async () => {
    await assertSilentBesideEnumSharingALabel({ suffix: true });
  });

  it("should warn about conflicting predicate without enum", async () => {
    const model: any = await newModel();
    ((klass: any) => {
      klass.prototype.isParked = function (this: any) {
        return false;
      };
    })(model);
    model.stateMachine((m: any) => {
      m.state("parked");
    });
    expect(stderrIO.string()).toMatch(
      /^Instance method "isParked" is already defined in .+, use generic helper instead/,
    );
  });

  it("should keep enum and prefixed predicates", async () => {
    model.stateMachine("status", (m: any) => {
      m.state("pending", "processing");
    });
    const record: any = await model.createBang({ status: "pending" });
    expect(record.isPending()).toBeTruthy();
    expect(record.isProcessing()).toBeFalsy();
    expect(record.isStatusPending()).toBeTruthy();
    expect(record.isStatusProcessing()).toBeFalsy();
  });
  async function assertSilentBesideEnumSharingALabel(options: object) {
    await addColumn(model, "review", "integer", { default: 0 });
    model.enum("review", { pending: 0, approved: 1 }, options);
    model.stateMachine("status", (m: any) => {
      m.state("pending", "processing");
    });
    expect(stderrIO.string()).not.toMatch(/is already defined/);
  }
});
