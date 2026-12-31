/* eslint-disable prefer-rest-params */
import { rbInspect, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Set } from "@blazetrails/ruby-compat/set";
import { describe, expect, it, vi } from "vitest";
import { Flipper } from "../../lib/flipper.js";

const { Types } = Flipper;

describe("Types::Actor", () => {
  it("never calls the wrapped actor's then when awaited", async () => {
    const then = vi.fn();
    const actor = new Types.Actor({ flipperId: "User;1", then });
    expect(await actor).toBe(actor);
    expect(then).not.toHaveBeenCalled();
  });

  it("reads flipper_id from a reader and from a method", () => {
    const id = {
      id: 7,
      flipperId() {
        return `User;${this.id}`;
      },
    };
    expect(new Types.Actor(id).value).toBe("User;7");
    expect(new Types.Actor(new Flipper.Actor("User;7")).value).toBe("User;7");
    expect(new Types.Actor(new Types.Actor(id)).value).toBe("User;7");
  });

  it("forwards readers, writers and arguments, and answers undefined for the rest", () => {
    const wrapped = {
      flipperId: "User;1",
      _plan: "basic",
      get plan() {
        return this._plan;
      },
      set plan(value: string) {
        this._plan = value;
      },
      add: (a: number, b: number) => a + b,
      inspect: () => "wrapped",
    };
    const actor = new Types.Actor(wrapped);
    expect(actor.plan).toBe("basic");
    actor.plan = "pro";
    expect(wrapped.plan).toBe("pro");
    expect(Object.hasOwn(actor, "plan")).toBe(false);
    expect(actor.add(1, 2)).toBe(3);
    expect(actor.frankenstein).toBeUndefined();
    expect(rbInspect(actor)).not.toBe("wrapped");
  });

  it("compares by class and value", () => {
    const actor = new Types.Actor(new Flipper.Actor("User;1"));
    expect(actor.eql(new Types.Actor({ flipperId: "User;1" }))).toBe(true);
    expect(actor.eql(new Flipper.Actor("User;1"))).toBe(false);
  });
});

describe("Types::Group", () => {
  it("passes a one-parameter block the actor alone, and any other block the context too", () => {
    const calls: unknown[][] = [];
    const one = new Types.Group("one", function (_actor) {
      calls.push([...arguments]);
    });
    const two = new Types.Group("two", function (_actor, _context) {
      calls.push([...arguments]);
    });
    const none = new Types.Group("none", function () {
      calls.push([...arguments]);
    });
    for (const group of [one, two, none]) group.isMatch("actor", "context");
    expect(calls).toEqual([["actor"], ["actor", "context"], ["actor", "context"]]);
  });

  it("counts a block's parameters as a proc's arity does, so a default is not required", () => {
    const calls: unknown[][] = [];
    const second = new Types.Group("second", function (_actor, _context = null) {
      calls.push([...arguments]);
    });
    const first = new Types.Group("first", function (_actor = null) {
      calls.push([...arguments]);
    });
    const splat = new Types.Group("splat", (...args) => calls.push(args));
    for (const group of [second, first, splat]) group.isMatch("actor", "context");
    expect(calls).toEqual([["actor"], ["actor", "context"], ["actor"]]);
  });

  it("matches nothing without a block, and wraps through a resolver", () => {
    const group = new Types.Group("admins");
    expect(group.isMatch("actor", "context")).toBe(false);
    expect(Types.Group.wrap(group)).toBe(group);
    expect(Types.Group.wrap("admins", { group: () => group })).toBe(group);
  });
});

describe("Groups", () => {
  it("registers, finds and clears groups in the host's registry", () => {
    const host = {
      ...Flipper.Groups,
      groupsRegistry: new Flipper.Registry<InstanceType<typeof Types.Group>>(),
    };
    const admins = host.register("admins", (actor) => actor.isAdmin());
    expect(admins.isMatch({ isAdmin: () => true }, "context")).toBe(true);
    expect(host.group("admins")).toBe(admins);
    expect(host.groups()).toEqual(new Set([admins]));
    expect(host.groupNames()).toEqual(new Set(["admins"]));
    expect([host.isGroupExists("admins"), host.isGroupExists("staff")]).toEqual([true, false]);
    expect(host.group("staff").isMatch("actor", "context")).toBe(false);

    const subject = () => host.register("admins");
    expect(subject).toThrow(Flipper.DuplicateGroup);
    expect(subject).toThrow("Group :admins has already been registered");

    host.unregisterGroups();
    expect(host.groups()).toEqual(new Set());
  });
});

describe("Type", () => {
  it("has a reader for its value and no writer", () => {
    const boolean = new Types.Boolean();
    expect(() => Object.assign(boolean, { value: false })).toThrow(TypeError);
    expect(rbObjRespondTo(boolean, "value=")).toBe(false);
    expect(boolean.value).toBe(true);
  });
});

describe("Types::Percentage", () => {
  it("keeps a fraction, and names it when it is out of range", () => {
    expect(new Types.PercentageOfTime("12.5").value).toBe(12.5);
    expect(() => new Types.PercentageOfActors("100.5")).toThrow("but was 100.5");
    expect(new Types.PercentageOfActors(5).eql(new Types.PercentageOfTime(5))).toBe(false);
  });
});
