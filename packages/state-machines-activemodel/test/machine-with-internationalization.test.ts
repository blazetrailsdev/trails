import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { preloadTranslationFiles, registerFileReader, Simple } from "@blazetrails/i18n";
import { beforeEach, describe, expect, it } from "vitest";
import { I18n } from "@blazetrails/activemodel";
import { Validations } from "@blazetrails/activemodel/validations";
import { include } from "@blazetrails/ruby-compat/include";
import { Machine } from "@blazetrails/state-machines";
import { newModel } from "./test-helper.js";

describe("MachineWithInternationalizationTest", () => {
  let model: any;
  let originalLoadPath: any;

  beforeEach(() => {
    I18n.setBackend(new Simple());
    model = newModel((klass: any) => {
      include(klass, Validations);
    });
  });

  it("should use defaults", () => {
    I18n.backend().storeTranslations("en", {
      activemodel: { errors: { messages: { invalid_transition: "cannot %{event}" } } },
    });
    const machine: any = new Machine(model, { action: "save" });
    machine.state("parked", "idling");
    machine.event("ignite");
    const record: any = new model({ state: "idling" });
    machine.invalidate(record, "state", "invalidTransition", [["event", "ignite"]]);
    expect(record.errors.fullMessages).toEqual(['State cannot transition via "ignite"']);
  });

  it("should allow customized error key", () => {
    I18n.backend().storeTranslations("en", {
      activemodel: { errors: { messages: { bad_transition: "cannot %{event}" } } },
    });
    const machine: any = new Machine(model, {
      action: "save",
      messages: { invalidTransition: ":bad_transition" },
    });
    machine.state("parked", "idling");
    const record: any = new model();
    record.state = "idling";
    machine.invalidate(record, "state", "invalidTransition", [["event", "ignite"]]);
    expect(record.errors.fullMessages).toEqual(["State cannot ignite"]);
  });

  it("should allow customized error string", () => {
    const machine: any = new Machine(model, {
      action: "save",
      messages: { invalidTransition: "cannot %{event}" },
    });
    machine.state("parked", "idling");
    const record: any = new model({ state: "idling" });
    machine.invalidate(record, "state", "invalidTransition", [["event", "ignite"]]);
    expect(record.errors.fullMessages).toEqual(["State cannot ignite"]);
  });

  it("should allow customized state key scoped to class and machine", () => {
    I18n.backend().storeTranslations("en", {
      activemodel: { state_machines: { foo: { state: { states: { parked: "shutdown" } } } } },
    });
    const machine: any = new Machine(model);
    machine.state("parked");
    expect(machine.state("parked").humanName(model)).toEqual("shutdown");
  });

  it("should allow customized state key scoped to class", () => {
    I18n.backend().storeTranslations("en", {
      activemodel: { state_machines: { foo: { states: { parked: "shutdown" } } } },
    });
    const machine: any = new Machine(model);
    machine.state("parked");
    expect(machine.state("parked").humanName(model)).toEqual("shutdown");
  });

  it("should allow customized state key scoped to machine", () => {
    I18n.backend().storeTranslations("en", {
      activemodel: { state_machines: { state: { states: { parked: "shutdown" } } } },
    });
    const machine: any = new Machine(model);
    machine.state("parked");
    expect(machine.state("parked").humanName(model)).toEqual("shutdown");
  });

  it("should allow customized state key unscoped", () => {
    I18n.backend().storeTranslations("en", {
      activemodel: { state_machines: { states: { parked: "shutdown" } } },
    });
    const machine: any = new Machine(model);
    machine.state("parked");
    expect(machine.state("parked").humanName(model)).toEqual("shutdown");
  });

  it("should support nil state key", () => {
    I18n.backend().storeTranslations("en", {
      activemodel: { state_machines: { states: { nil: "empty" } } },
    });
    const machine: any = new Machine(model);
    expect(machine.state(null).humanName(model)).toEqual("empty");
  });

  it("should allow customized event key scoped to class and machine", () => {
    I18n.backend().storeTranslations("en", {
      activemodel: { state_machines: { foo: { state: { events: { park: "stop" } } } } },
    });
    const machine: any = new Machine(model);
    machine.event("park");
    expect(machine.event("park").humanName(model)).toEqual("stop");
  });

  it("should allow customized event key scoped to class", () => {
    I18n.backend().storeTranslations("en", {
      activemodel: { state_machines: { foo: { events: { park: "stop" } } } },
    });
    const machine: any = new Machine(model);
    machine.event("park");
    expect(machine.event("park").humanName(model)).toEqual("stop");
  });

  it("should allow customized event key scoped to machine", () => {
    I18n.backend().storeTranslations("en", {
      activemodel: { state_machines: { state: { events: { park: "stop" } } } },
    });
    const machine: any = new Machine(model);
    machine.event("park");
    expect(machine.event("park").humanName(model)).toEqual("stop");
  });

  it("should allow customized event key unscoped", () => {
    I18n.backend().storeTranslations("en", {
      activemodel: { state_machines: { events: { park: "stop" } } },
    });
    const machine: any = new Machine(model);
    machine.event("park");
    expect(machine.event("park").humanName(model)).toEqual("stop");
  });

  it("should have locale once in load path", () => {
    expect(
      I18n.loadPath().filter((path: any) => /active-model\/locale\.js$/.test(path)).length,
    ).toEqual(1);
  });

  it("should prefer other locales first", async () => {
    try {
      originalLoadPath = I18n.loadPath();
      I18n.setBackend(new Simple());
      await I18n.setLoadPath([fileURLToPath(new URL("./files/en.yml", import.meta.url))]);
      registerFileReader((filename) => readFile(filename, "utf8"));
      await preloadTranslationFiles();
      const machine: any = new Machine(model);
      machine.state("parked", "idling");
      machine.event("ignite");
      const record: any = new model({ state: "idling" });
      machine.invalidate(record, "state", "invalidTransition", [["event", "ignite"]]);
      expect(record.errors.fullMessages).toEqual(["State cannot ignite"]);
    } finally {
      await I18n.setLoadPath(originalLoadPath);
    }
  });
});
