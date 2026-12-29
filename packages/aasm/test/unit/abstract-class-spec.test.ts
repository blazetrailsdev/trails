/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from "vitest";
import { Base, Person } from "../models/active-record/person.js";
import { names } from "../support/names.js";
import { loadSchema } from "../support/schema.js";
import "../test-helper.js";

describe("Abstract subclassing", () => {
  loadSchema(Person);

  it("should have the parent states", () => {
    for (const state of Person.aasm().states) {
      expect(names(Base.aasm().states)).toContain(state.name);
    }
    expect(names(Person.aasm().states)).toEqual(names(Base.aasm().states));
  });

  it("should have the same events as its parent", () => {
    expect(names(Base.aasm().events)).toEqual(names(Person.aasm().events));
  });

  it("should not break aasm methods when super class is abstract_class", async () => {
    const person: any = new Person();
    person.status = "active";
    await person.deactivateBang();
    expect(person.aasm().currentState).toBe("inactive");
  });
});
