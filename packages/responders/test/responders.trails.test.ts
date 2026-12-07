import { describe, expect, it } from "vitest";
import { Responders, Trailtie, VERSION } from "@blazetrails/responders";
import { Customer, Quiz } from "./support/models.js";
import { rbModName } from "@blazetrails/ruby-compat";
import { Address, MyEngine, Routes } from "./test-helper.js";

describe("Responders", () => {
  it("loads the gem entry and its test support", () => {
    expect(VERSION).toBe("3.2.1");
    expect(Responders.name).toBe("Responders");
    expect(Routes).toBeDefined();
    expect(new Address().isPersisted()).toBe(true);
    expect(new Customer("david", 13).isPersisted()).toBe(true);
    expect(new Quiz.Store("x", null).isPersisted()).toBe(false);
  });
});

describe("namespaced test models", () => {
  it("names each model after its Ruby constant path", () => {
    expect(Quiz.Question.modelName.name).toBe("Quiz::Question");
    expect(Quiz.Question.modelName.singular).toBe("quiz_question");
    expect(Quiz.Store.modelName.singular).toBe("quiz_store");
    expect(rbModName(MyEngine.Business)).toBe("MyEngine::Business");
  });
});

describe("Responders::Railtie", () => {
  it("is named after its Ruby constant path", () => {
    expect(Responders.Trailtie).toBe(Trailtie);
    expect(Trailtie.railtieName()).toBe("responders_trailtie");
  });
});

describe("Customer#to_json", () => {
  it("encodes its hash", () => {
    expect(new Customer("david", 13).toJSON()).toBe('{"name":"david","id":13}');
  });
});
