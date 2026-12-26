/* eslint-disable @typescript-eslint/no-explicit-any */
import { performedPairs } from "./test-helper.js";
import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { uniq } from "@blazetrails/ruby-compat/array";
import { extend } from "@blazetrails/ruby-compat/include";
import { iseqLocationSetup } from "@blazetrails/ruby-compat/method";
import { MacroMethods } from "@blazetrails/state-machines";
import { Builder, Introspection } from "@blazetrails/state-machines-diagram";

class TestClass {
  [key: string]: any;

  static {
    extend(this, MacroMethods);
  }

  constructor() {
    this.initializeStateMachines();
  }
}

function newClass(block: (klass: any) => unknown): any {
  const klass = (() => class extends TestClass {})();
  block(klass);
  return klass;
}

describe("BuilderTest", () => {
  class Golem extends TestClass {
    static {
      (this as any).stateMachine({ initial: "guarding" }, (machine: any) => {
        machine.state("dormant");

        machine.event("hold_position", (event: any) =>
          event.transition({ from: ["guarding", "dormant"], to: event.same }),
        );
      });
    }
  }

  class Hatch extends TestClass {
    static {
      (this as any).stateMachine({ initial: "sealed" }, (machine: any) => {
        machine.state("ajar");
        machine.state("open");

        machine.event("release", (event: any) =>
          event.transition({ sealed: event.all.except("ajar") }),
        );
      });
    }
  }

  it("loopback over several states draws only the transitions the machine performs", async () => {
    expect(await drawnPairs(Golem)).toEqual(await performedPairs(Golem));
  });

  it("excluded target is never drawn as the destination", async () => {
    expect(await drawnPairs(Hatch)).toEqual(await performedPairs(Hatch));
  });

  class Oddity extends TestClass {
    static {
      (this as any).stateMachine("gate", { initial: "closed" }, (machine: any) => {
        machine.state("open");
      });

      (this as any).stateMachine("alarm", { initial: "off" }, (machine: any) => {
        machine.state("on");
      });

      (this as any).stateMachine("state", { initial: "idle" }, (machine: any) => {
        machine.state(null, "nil_state", "*", " ", "%2a", "a[b");

        machine.event("go", (event: any) => event.transition({ idle: "*" }));

        machine.event(" ", (event: any) => event.transition({ "*": " " }));

        machine.event("", (event: any) => event.transition({ " ": null }));

        machine.event("reset", (event: any) =>
          event.transition({ from: [null, "nil_state", "%2a", "a[b"], to: "idle" }),
        );

        machine.event("check", (event: any) =>
          event.transition(
            { idle: "idle" },
            {
              ifAnyState: { gate: "open", alarm: "on" },
              unlessAllStates: { gate: "closed", alarm: "off" },
            },
          ),
        );
      });
    }
  }

  class Alone extends TestClass {
    static {
      (this as any).stateMachine({ initial: "alone" });
    }
  }

  class Empty extends TestClass {
    static {
      (this as any).stateMachine({ initial: "" }, (machine: any) => {
        machine.event("go", (event: any) => event.transition({ "": "done" }));
      });
    }
  }

  class NilAndEmpty extends TestClass {
    static {
      (this as any).stateMachine({ initial: "idle" }, (machine: any) => {
        machine.state(null);

        machine.event("clear", (event: any) => event.transition({ idle: "" }));
      });
    }
  }

  it("every legal state name gets its own diagram id", async () => {
    const builder = new Builder((Oddity as any).stateMachines.get("state"));
    const diagram = await builder.build();

    const ids = diagram.states.map((it) => it.id);

    expect(ids).toEqual([...new Set(ids)]);
    expect([...ids].sort()).toEqual(
      ["idle", "nil_state", "%6e696c5f7374617465", "%2a", "%20", "%253261", "a[b"].sort(),
    );
    const names = ids.map((id) => builder.stateMetadata!.get(id)!.name);

    const toS = (name: string | null): string => name ?? "";
    const byToS = (a: string | null, b: string | null): number => (toS(a) < toS(b) ? -1 : 1);
    expect(names.sort(byToS)).toEqual(
      ["idle", null, "nil_state", "*", " ", "%2a", "a[b"].sort(byToS),
    );
  });

  it("the nil state reads as the core shows it", async () => {
    const builder = new Builder((Oddity as any).stateMachines.get("state"));
    await builder.build();

    expect(builder.stateMetadata!.get("nil_state")!.name).toBeNull();
    expect(builder.stateMetadata!.get("nil_state")!.label).toEqual("nil");
    expect(builder.stateMetadata!.get("%6e696c5f7374617465")!.label).toEqual("nil_state");
  });

  class Nameless extends TestClass {
    static {
      (this as any).stateMachine("state", { initial: "idle" }, (machine: any) => {
        machine.state("idle", { humanName: () => null });

        machine.event("go", { humanName: () => null }, (event: any) =>
          event.transition({ idle: "done" }),
        );
      });
    }
  }

  it("a nil human name falls back to the name", async () => {
    const builder = new Builder((Nameless as any).stateMachines.get("state"), {
      humanNames: true,
    });
    const diagram = await builder.build();

    expect(builder.stateMetadata!.get("idle")!.label).toEqual("idle");
    expect(diagram.states[0].label).toEqual("idle");
    expect(builder.transitionMetadata!.map((it) => it.label)).toEqual(["go"]);
    expect(diagram.transitions.map((it) => it.label)).toEqual(["go"]);
  });

  it("an empty state name is escaped", async () => {
    const builder = new Builder((Empty as any).stateMachines.get("state"));
    const diagram = await builder.build();

    expect(diagram.states.map((it) => it.id)).toEqual(["%", "done"]);
    expect(builder.stateMetadata!.get("%")!.name).toEqual("");
    expect(diagram.transitions.map((it) => [it.sourceStateId, it.targetStateId])).toEqual([
      ["%", "done"],
    ]);
  });

  it("nil and an empty name are two states", async () => {
    const builder = new Builder((NilAndEmpty as any).stateMachines.get("state"));
    const diagram = await builder.build();

    expect(diagram.states.map((it) => it.id)).toEqual(["idle", "%", "nil_state"]);
    expect(diagram.transitions.map((it) => [it.sourceStateId, it.targetStateId])).toEqual([
      ["idle", "%"],
    ]);
    expect(diagram.states.map((it) => builder.stateMetadata!.get(it.id)!.name)).toEqual([
      "idle",
      "",
      null,
    ]);
  });

  it("blank names stay in the metadata not the diagram", async () => {
    const builder = new Builder((Oddity as any).stateMachines.get("state"));
    const diagram = await builder.build();

    expect(diagram.states.find((state) => state.id === "%20")!.label).toBeNull();
    expect(builder.stateMetadata!.get("%20")!.label).toEqual(" ");
    expect(
      builder.transitionMetadata!.map((data) => data.label).filter((it) => it.trim() === ""),
    ).toEqual([" ", ""]);
    expect(diagram.transitions.every((transition) => transition.label?.trim() !== "")).toBeTruthy();
  });

  it("state guards keep their group and kind", async () => {
    const builder = new Builder((Oddity as any).stateMachines.get("state"));
    const guard = (await builder.build()).transitions.find(
      (transition) => transition.label === "check",
    )!.guard;

    expect(guard).toEqual(
      "unlessAllStates (gate=closed, alarm=off) && ifAnyState (gate=open, alarm=on)",
    );
  });

  it("a state both initial and final keeps both", async () => {
    const builder = new Builder((Alone as any).stateMachines.get("state"));
    await builder.build();

    expect(builder.stateMetadata!.get("alone")!.initial).toBeTruthy();
    expect(builder.stateMetadata!.get("alone")!.final).toBeTruthy();
  });

  class Vault extends TestClass {
    static {
      (this as any).stateMachine("state", { initial: "locked" }, (machine: any) => {
        machine.beforeTransition({ from: "locked", do: "warmUp" });
        machine.beforeTransition({ on: "open", do: "logOpen" });
        machine.aroundTransition({ to: "opened", do: "wrap" });
        machine.afterTransition({ to: "opened", do: "announce" });
        machine.beforeTransition({ if: "isAudited", do: "audit" });

        machine.event("open", (event: any) =>
          event.transition(
            { locked: "opened" },
            { if: ["keyTurned", "codeEntered"], unless: ["alarm", "jammed"] },
          ),
        );

        machine.event("close", (event: any) =>
          event.transition({ opened: "locked" }, { if: "shut? || slammed?", unless: "!latched?" }),
        );
      });
    }
  }

  it("an array condition is each of its conditions", async () => {
    const builder = new Builder((Vault as any).stateMachines.get("state"));
    const transition = (await builder.build()).transitions[0];

    expect(transition.guard).toEqual("keyTurned && codeEntered && !alarm && !jammed");
    expect(builder.transitionMetadata![0].conditions).toEqual({
      if: ["keyTurned", "codeEntered"],
      unless: ["alarm", "jammed"],
    });
  });

  it("a condition names the method the core calls", async () => {
    const builder = new Builder((Vault as any).stateMachines.get("state"));

    expect((await builder.build()).transitions[0].guard).not.toContain("?");
  });

  it("code conditions stay one term of the guard", async () => {
    const transition = (
      await new Builder((Vault as any).stateMachines.get("state")).build()
    ).transitions.at(-1)!;

    expect(transition.guard).toEqual("(shut? || slammed?) && !(!latched?)");
  });

  it("callbacks are those the core runs on each transition", async () => {
    const builder = new Builder((Vault as any).stateMachines.get("state"));
    const diagram = await builder.build();

    const [open, close] = builder.transitionMetadata!.map((it) => it.callbacks);

    expect(open).toEqual({
      before: ["warmUp", "logOpen", "audit (if isAudited)"],
      around: ["wrap"],
      after: ["announce"],
    });
    expect(close).toEqual({ before: ["audit (if isAudited)"], around: [], after: [] });
    expect(diagram.transitions[0].action).toEqual(
      "warmUp, logOpen, wrap, audit (if isAudited), announce",
    );
  });

  class Nested extends TestClass {
    log: string[] = [];

    static {
      (this as any).stateMachine("state", { initial: "idle" }, (machine: any) => {
        machine.beforeTransition((o: any) => o.log.push("before1"));
        machine.aroundTransition(async (o: any, _t: any, block: any) => {
          o.log.push("around1 enter");
          await block();
          o.log.push("around1 exit");
        });
        machine.beforeTransition((o: any) => o.log.push("before2"));
        machine.aroundTransition(async (o: any, _t: any, block: any) => {
          o.log.push("around2 enter");
          await block();
          o.log.push("around2 exit");
        });
        machine.afterTransition((o: any) => o.log.push("after1"));

        machine.event("go", (event: any) => event.transition({ idle: "done" }));
      });
    }
  }

  it("the callback sequence is the order the core runs them", async () => {
    const object = new Nested();
    await object.go();
    const machine = (Nested as any).stateMachines.get("state");
    const sequence = await Introspection.callbackSequence(machine, "idle", "done", "go", {
      branch: machine.events.get("go").branches[0],
    });

    expect(object.log).toEqual([
      "before1",
      "around1 enter",
      "before2",
      "around2 enter",
      "around2 exit",
      "around1 exit",
      "after1",
    ]);
    expect(sequence.map((it) => [it.kind, it.phase])).toEqual([
      ["before", null],
      ["around", "enter"],
      ["before", null],
      ["around", "enter"],
      ["around", "exit"],
      ["around", "exit"],
      ["after", null],
    ]);
    expect([sequence[4].label, sequence[5].label]).toEqual([sequence[3].label, sequence[1].label]);
  });

  it("callbacks follow the source of each pair of a branch", async () => {
    const klass = newClass((klass) => {
      klass.stateMachine("state", { initial: "a" }, (machine: any) => {
        machine.state("b");
        machine.beforeTransition({ from: "a", do: "onlyFromA" });

        machine.event("go", (event: any) => event.transition({ from: ["a", "b"], to: "c" }));
      });
    });

    const builder = new Builder(klass.stateMachines.get("state"));
    await builder.build();

    expect(builder.transitionMetadata!.map((it) => it.callbacks.before)).toEqual([
      ["onlyFromA"],
      [],
    ]);
  });

  it("a bound callback shows where the user wrote it", async () => {
    const line = 12;
    const block = () => null;
    iseqLocationSetup(block, "/test/builder.test.ts", line);
    const klass = newClass((klass) => {
      klass.stateMachine("state", { initial: "idle" }, (machine: any) => {
        machine.beforeTransition({ bindToObject: true }, block);
        machine.event("go", (event: any) => event.transition({ idle: "done" }));
      });
    });
    const builder = new Builder(klass.stateMachines.get("state"));
    await builder.build();

    expect(builder.transitionMetadata![0].callbacks.before).toEqual([
      `lambda@builder.test.ts:${line}`,
    ]);
  });

  // PERMANENT-SKIP: `Symbol#to_proc` has no JS form
  it.skip("a symbol to proc callback shows its symbol", () => {});

  it("partial builds hold only their part", async () => {
    const machine = (Vault as any).stateMachines.get("state");
    const event = machine.events.get("close");

    const builder = new Builder(machine);
    const diagram = await builder.buildBranch(event.branches[0], event);

    expect(builder.scope).toEqual("Event: close, branch 1");
    expect(diagram.transitions.map((it) => [it.sourceStateId, it.targetStateId])).toEqual([
      ["opened", "locked"],
    ]);
    expect(diagram.states.map((it) => it.id)).toEqual(["locked", "opened"]);
    expect(builder.transitionMetadata!.length).toEqual(1);
  });

  class Shadowed extends TestClass {
    static {
      (this as any).stateMachine("state", { initial: "a" }, (machine: any) => {
        machine.state("b", "c", "d");

        machine.event("go", (event: any) => {
          event.transition({ a: "b" });
          event.transition({ from: ["a", "b"], to: "c" });
          event.transition(
            new Map<any, any>([
              ["c", "d"],
              [["c"], "a"],
            ]),
          );
        });
      });
    }
  }

  it("draws only what the core performs from each source", async () => {
    expect(await drawnPairs(Shadowed)).toEqual(await performedPairs(Shadowed));
    expect(await drawnPairs(Shadowed)).toEqual([
      ["a", "b"],
      ["b", "c"],
      ["c", "d"],
    ]);
  });

  async function built(block: (klass: any) => unknown): Promise<Builder> {
    const klass = newClass((klass) => {
      klass.prototype.isOk = () => true;
      block(klass);
    });
    const builder = new Builder(klass.stateMachines.get("state"));
    await builder.build();
    return builder;
  }

  it("nil false and empty conditions are no condition as in the core", async () => {
    const builder = await built((klass) => {
      klass.stateMachine("state", { initial: "idle" }, (machine: any) => {
        machine.event("go", (event: any) => {
          event.transition({ idle: "a" }, { if: false, unless: null });
          event.transition({ idle: "b" }, { if: [] });
        });
      });
    });

    const drawn = builder.diagram!.transitions.map((it) => [
      it.sourceStateId,
      it.targetStateId,
      it.guard,
    ]);

    expect(drawn).toEqual([["idle", "a", null]]);
  });

  it("a condition the core cannot evaluate is refused", async () => {
    for (const condition of [true, ["isOk", 1]]) {
      await expect(
        built((klass) =>
          klass.stateMachine("state", { initial: "idle" }, (machine: any) => {
            machine.event("go", (event: any) => event.transition({ idle: "a" }, { if: condition }));
          }),
        ),
      ).rejects.toThrow(ArgumentError);
    }
  });

  // PERMANENT-SKIP: packages/state-machines/CLAUDE.md, "Ruby-source strings are not evaluated"
  it.skip("string conditions the core always reads the same are resolved", () => {});

  // PERMANENT-SKIP: packages/state-machines/CLAUDE.md, "Ruby-source strings are not evaluated"
  it.skip("the core skips a branch whose code condition never passes", () => {});

  // PERMANENT-SKIP: packages/state-machines/CLAUDE.md, "Ruby-source strings are not evaluated"
  it.skip("code the core refuses is refused whatever it would yield", () => {});

  function coreAndBuilder(block: (klass: any) => unknown): [any, () => Promise<Builder>] {
    const klass = newClass((klass) => {
      klass.prototype.foo = () => null;
      klass.prototype.isOk = () => true;
      block(klass);
    });
    return [
      klass,
      async () => {
        const builder = new Builder(klass.stateMachines.get("state"));
        await builder.build();
        return builder;
      },
    ];
  }

  async function assertUnevaluatedConditionIsLeftAlone(
    block: (klass: any) => unknown,
  ): Promise<void> {
    const [klass, build] = coreAndBuilder(block);
    const object = new klass();
    await object.go();

    expect(object.state).toEqual("b");
    expect(
      (await build()).diagram!.transitions.map((it) => [it.sourceStateId, it.targetStateId]),
    ).toEqual([["a", "b"]]);
  }

  it("a callback of another event is not checked", async () => {
    await assertUnevaluatedConditionIsLeftAlone((klass) => {
      klass.stateMachine("state", { initial: "a" }, (machine: any) => {
        machine.beforeTransition({ on: "other", if: "system('x')", do: "foo" });
        machine.event("go", (event: any) => event.transition({ a: "b" }));
      });
    });
  });

  it("a branch an unguarded one shadows is not checked", async () => {
    await assertUnevaluatedConditionIsLeftAlone((klass) => {
      klass.stateMachine("state", { initial: "a" }, (machine: any) => {
        machine.event("go", (event: any) => {
          event.transition({ a: "b" });
          event.transition({ a: "c" }, { if: "system('x')" });
        });
      });
    });
  });

  // PERMANENT-SKIP: packages/state-machines/CLAUDE.md, "Ruby-source strings are not evaluated"
  it.skip("an if after one that always fails is not checked", () => {});

  // PERMANENT-SKIP: packages/state-machines/CLAUDE.md, "Ruby-source strings are not evaluated"
  it.skip("unless is checked even when if already failed as in the core", () => {});

  // PERMANENT-SKIP: packages/state-machines/CLAUDE.md, "Ruby-source strings are not evaluated"
  it.skip("a callback condition is checked once its transition matches", () => {});

  // PERMANENT-SKIP: packages/state-machines/CLAUDE.md, "Ruby-source strings are not evaluated"
  it.skip("unless and callback code get the core check too", () => {});

  // PERMANENT-SKIP: packages/state-machines/CLAUDE.md, "Ruby-source strings are not evaluated"
  it.skip("code that does not parse is refused as in the core", () => {});

  it("a callback shows the conditions it runs under", async () => {
    const builder = await built((klass) => {
      klass.stateMachine("state", { initial: "idle" }, (machine: any) => {
        machine.beforeTransition({ on: "go", if: "isEnabled", unless: ["muted"], do: "audit" });
        machine.afterTransition({ on: "go", if: false, do: "log" });
        machine.event("go", (event: any) => event.transition({ idle: "a" }));
      });
    });

    expect(builder.transitionMetadata![0].callbacks).toEqual({
      before: ["audit (if isEnabled && unless muted)"],
      around: [],
      after: ["log"],
    });
  });

  it("an anonymous owner leaves no blank in the title", async () => {
    const klass = newClass((klass) => klass.stateMachine({ initial: "idle" }));

    expect((await new Builder(klass.stateMachines.get("state")).build()).title).toEqual(
      "state State Machine",
    );
  });

  async function drawnPairs(klass: any): Promise<string[][]> {
    return uniq(
      (await new Builder(klass.stateMachines.get("state")).build()).transitions.map(
        (transition) => [transition.sourceStateId, transition.targetStateId],
      ),
    ).sort();
  }
});
