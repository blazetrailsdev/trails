import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbPathToClass } from "@blazetrails/ruby-compat/variable";
import { rbEql } from "@blazetrails/ruby-compat/rb-equal";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { StateDiagram } from "@blazetrails/state-machines-diagram";
import { Base } from "@blazetrails/state-machines-diagram/diagrams/base";
import { Check } from "@blazetrails/state-machines-diagram/diagrams/check";
import { State } from "@blazetrails/state-machines-diagram/diagrams/elements/state";
import { assertError } from "./test-helper.js";

function door(title: string | null = null): StateDiagram {
  const diagram = new StateDiagram({ title });
  diagram.addState({ id: "open", label: "Open" });
  diagram.addState({ id: "closed" });
  diagram.addTransition({ sourceStateId: "open", targetStateId: "closed" });
  return diagram;
}

describe("Diagrams::Base", () => {
  it("is abstract and restores a diagram by its type", () => {
    assertError(NotImplementedError, /Diagrams::Base is abstract/, () => new Base());
    expect(StateDiagram.type()).toBe("state_diagram");
    expect(Base.fromH(door().toH())).toBeInstanceOf(StateDiagram);
    assertError(ArgumentError, /not a known diagram type: "sankey"/, () =>
      Base.fromH({ type: "sankey", data: {} }),
    );
    assertError(ArgumentError, /not a state_diagram diagram type: nil/, () =>
      StateDiagram.fromH({ data: {} }),
    );
    assertError(ArgumentError, /no :data/, () => Base.fromH({ type: "state_diagram" }));
  });

  it("checks what it restores", () => {
    const { checksum: _checksum, ...hash } = door().toH();
    assertError(ArgumentError, /checksum mismatch: expected bogus/, () =>
      Base.fromH({ ...hash, checksum: "bogus" }),
    );
    assertError(ArgumentError, /unknown keyword: :color/, () =>
      Base.fromH({ ...hash, data: { ...hash.data, color: "red" } }),
    );
    assertError(ArgumentError, /unknown keyword: :color/, () =>
      Base.fromH({ ...hash, data: { states: [{ id: "a", color: "red" }] } }),
    );
    assertError(TypeError, /states must be an Array, got Hash/, () =>
      Base.fromH({ ...hash, data: { states: {} } }),
    );
    assertError(ArgumentError, /missing keyword: :id$/, () =>
      Base.fromH({ ...hash, data: { states: [{}] } }),
    );
    assertError(ArgumentError, /missing keywords: :sourceStateId, :targetStateId/, () =>
      new StateDiagram().addTransition({} as never),
    );
    expect(Base.fromH({ ...hash, version: null }).version).toBeNull();
    expect(Base.fromH(new Map(Object.entries(hash))).equals(door())).toBe(true);
  });

  it("has plain data that leaves out what is nil", () => {
    expect(door().toH().data).toEqual({
      states: [{ id: "open", label: "Open" }, { id: "closed" }],
      transitions: [{ sourceStateId: "open", targetStateId: "closed" }],
    });
  });

  it("compares by type and content", () => {
    expect(rbEql(door(), door())).toBe(true);
    expect(door().hash()).toBe(door().hash());
    expect(door().equals(door("Door"))).toBe(false);
  });

  it("cannot be marshalled, nor can its elements", () => {
    assertError(TypeError, /Diagrams::StateDiagram cannot be marshalled/, () =>
      Marshal.dump(door()),
    );
    assertError(TypeError, /Diagrams::Elements::State cannot be marshalled/, () =>
      Marshal.dump(new State({ id: "open" })),
    );
  });

  it("lists what another diagram adds, removes and modifies", () => {
    const old = door();
    const other = new StateDiagram();
    other.addState({ id: "open", label: "Ajar" });
    other.addState({ id: "shut" });
    for (let copy = 0; copy < 2; copy++) {
      other.addTransition({ sourceStateId: "open", targetStateId: "open" });
    }

    expect(old.diff(other)).toEqual({
      states: {
        added: [other.states[1]],
        removed: [old.states[1]],
        modified: [{ old: old.states[0], new: other.states[0] }],
      },
      transitions: { added: [...other.transitions], removed: [...old.transitions] },
    });
    expect(old.diff(door())).toEqual({});
  });

  it("freezes its collections and elements", () => {
    const diagram = door();
    expect(Object.isFrozen(diagram.states)).toBe(true);
    expect(Object.isFrozen(diagram.states[0])).toBe(true);
  });
});

describe("Diagrams::Elements", () => {
  it("seats its elements under their Ruby names", () => {
    expect(rbPathToClass("Diagrams::Elements::State")).toBe(State);
  });
});

describe("Diagrams::Check", () => {
  it("rebuilds child elements from elements and hashes", () => {
    const [first, second] = Check.elements(
      [new State({ id: "a" }), { id: "b", label: "B" }],
      "states",
      State,
    );
    expect(first).toBeInstanceOf(State);
    expect((second as State).label).toBe("B");
    assertError(
      TypeError,
      /states must contain Diagrams::Elements::State or Hash, got String/,
      () => Check.elements(["a"], "states", State),
    );
  });

  it("refuses blank text and numbers JSON cannot hold", () => {
    assertError(ArgumentError, /id cannot be blank/, () => Check.string(" \t", "id"));
    expect(Check.string("\u00A0", "id")).toBe("\u00A0");
    expect(() => Check.nonNegative(-1, "n")).toThrow("n must be finite and >= 0, got -1");
    expect(() => Check.integer(2n ** 53n + 1n, "n")).toThrow("n must be between 0 and 2**53");
    expect(() => Check.version(1.5)).toThrow("version must be a String, Integer or nil, got Float");
  });
});
