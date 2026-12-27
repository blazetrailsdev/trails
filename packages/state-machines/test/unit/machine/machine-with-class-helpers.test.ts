import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { captureStderr, restoreStderr } from "../../support/stderr.js";
import { classModule, extend } from "@blazetrails/ruby-compat/include";
import { rbModToS } from "@blazetrails/ruby-compat/object";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";

describe("MachineWithClassHelpersTest", () => {
  let klass: any;
  let machine: any;
  let stderr: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
  });

  it("should not redefine existing public methods", () => {
    klass.states = function (this: any) {
      return [];
    };
    machine.defineHelper("class", "states", () => {});
    expect(klass.states()).toHaveLength(0);
  });

  it("should not redefine existing protected methods", () => {
    klass.states = function (this: any) {
      return [];
    };
    machine.defineHelper("class", "states", () => {});
    expect(klass.states()).toHaveLength(0);
  });

  it("should not redefine existing private methods", () => {
    klass.states = function (this: any) {
      return [];
    };
    machine.defineHelper("class", "states", () => {});
    expect(klass.states()).toHaveLength(0);
  });

  it("should warn if defined in superclass", () => {
    try {
      stderr = captureStderr();
      const superclass: any = class {
        [key: string]: any;
        constructor() {
          this.initializeStateMachines?.();
        }
        static park() {}
      };
      const klass: any = newClass(superclass);
      const machine: any = new Machine(klass);
      machine.defineHelper("class", "park", () => {});
      const location = rbObjMethod(superclass, "park").sourceLocation()!.join(":");
      expect(stderr.string()).toEqual(
        `Class method "park" is already defined in ${rbModToS(superclass)} at ${location}, use generic helper instead or set StateMachines::Machine.ignore_method_conflicts = true. Defining :state state machine on ${rbModToS(klass)}.\n`,
      );
    } finally {
      restoreStderr();
    }
  });

  it("should warn if defined in multiple superclasses", () => {
    try {
      stderr = captureStderr();
      const superclass1: any = class {
        [key: string]: any;
        constructor() {
          this.initializeStateMachines?.();
        }
        static park() {}
      };
      const superclass2: any = class extends superclass1 {
        static park() {}
      };
      const klass: any = newClass(superclass2);
      const machine: any = new Machine(klass);
      machine.defineHelper("class", "park", () => {});
      const location = rbObjMethod(superclass1, "park").sourceLocation()!.join(":");
      expect(stderr.string()).toEqual(
        `Class method "park" is already defined in ${rbModToS(superclass1)} at ${location}, use generic helper instead or set StateMachines::Machine.ignore_method_conflicts = true. Defining :state state machine on ${rbModToS(klass)}.\n`,
      );
    } finally {
      restoreStderr();
    }
  });

  it("should warn if defined in module prior to helper module", () => {
    try {
      stderr = captureStderr();
      const mod: any = class {
        static readonly [classModule] = true;
        park() {}
      };
      const klass: any = class {
        [key: string]: any;
        static {
          extend(this, mod);
        }
        constructor() {
          this.initializeStateMachines?.();
        }
      };
      const machine: any = new Machine(klass);
      machine.defineHelper("class", "park", () => {});
      const location = rbObjMethod(mod.prototype, "park").sourceLocation()!.join(":");
      expect(stderr.string()).toEqual(
        `Class method "park" is already defined in ${rbModToS(mod)} at ${location}, use generic helper instead or set StateMachines::Machine.ignore_method_conflicts = true. Defining :state state machine on ${rbModToS(klass)}.\n`,
      );
    } finally {
      restoreStderr();
    }
  });

  it("should not warn if defined in module after helper module", () => {
    try {
      stderr = captureStderr();
      const klass: any = newClass();
      const machine: any = new Machine(klass);
      const mod: any = class {
        static readonly [classModule] = true;
        park() {}
      };
      extend(klass, mod);
      machine.defineHelper("class", "park", () => {});
      expect(stderr.string()).toEqual("");
    } finally {
      restoreStderr();
    }
  });

  it("should define if ignoring method conflicts and defined in superclass", async () => {
    try {
      stderr = captureStderr();
      Machine.ignoreMethodConflicts = true;
      const superclass: any = class {
        [key: string]: any;
        constructor() {
          this.initializeStateMachines?.();
        }
        static park() {}
      };
      const klass: any = newClass(superclass);
      const machine: any = new Machine(klass);
      machine.defineHelper("class", "park", () => true);
      expect(stderr.string()).toEqual("");
      expect(await klass.park()).toBeTruthy();
    } finally {
      Machine.ignoreMethodConflicts = false;
      restoreStderr();
    }
  });

  it("should define nonexistent methods", () => {
    machine.defineHelper("class", "states", () => []);
    expect(klass.states()).toHaveLength(0);
  });

  it("should warn if defined multiple times", () => {
    try {
      stderr = captureStderr();
      machine.defineHelper("class", "states", () => {});
      machine.defineHelper("class", "states", () => {});
      expect(stderr.string()).toEqual(
        `Class method "states" is already defined in ${rbModToS(klass)} :state class helpers, use generic helper instead or set StateMachines::Machine.ignore_method_conflicts = true. Defining :state state machine on ${rbModToS(klass)}.\n`,
      );
    } finally {
      restoreStderr();
    }
  });

  it("should pass context as arguments", () => {
    let helperArgs: any = null;
    machine.defineHelper("class", "states", (...args: any[]) => {
      helperArgs = args;
    });
    klass.states();
    expect(helperArgs.length).toEqual(2);
    expect(helperArgs).toEqualRuby([machine, klass]);
  });

  it("should pass method arguments through", () => {
    let helperArgs: any = null;
    machine.defineHelper("class", "states", (...args: any[]) => {
      helperArgs = args;
    });
    klass.states(1, 2, 3);
    expect(helperArgs.length).toEqual(5);
    expect(helperArgs).toEqualRuby([machine, klass, 1, 2, 3]);
  });

  // PERMANENT-SKIP: packages/state-machines/CLAUDE.md, "Ruby-source strings are not evaluated"
  it.skip("should allow string evaluation", () => {});
});
