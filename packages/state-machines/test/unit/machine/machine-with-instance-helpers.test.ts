import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModDefineMethod, rbModToS } from "@blazetrails/ruby-compat/object";
import { captureStderr, restoreStderr } from "../../support/stderr.js";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";

describe("MachineWithInstanceHelpersTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let stderr: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    object = new klass();
  });

  it("should not redefine existing public methods", async () => {
    rbModDefineMethod(klass, "park", function (this: any) {
      return true;
    });
    machine.defineHelper("instance", "park", () => {});
    expect(await object.park()).toBeTruthy();
  });

  it("should not redefine existing protected methods", async () => {
    rbModDefineMethod(klass, "park", function (this: any) {
      return true;
    });
    machine.defineHelper("instance", "park", () => {});
    expect(await object.park()).toBeTruthy();
  });

  it("should not redefine existing private methods", async () => {
    rbModDefineMethod(klass, "park", function (this: any) {
      return true;
    });
    machine.defineHelper("instance", "park", () => {});
    expect(await object.park()).toBeTruthy();
  });

  it("should warn if defined in superclass", () => {
    try {
      stderr = captureStderr();
      const superclass: any = class {
        [key: string]: any;
        constructor() {
          this.initializeStateMachines?.();
        }
        park() {}
      };
      const klass: any = newClass(superclass);
      const machine: any = new Machine(klass);
      machine.defineHelper("instance", "park", () => {});
      const location = rbObjMethod(superclass.prototype, "park").sourceLocation()!.join(":");
      expect(stderr.string()).toEqual(
        `Instance method "park" is already defined in ${rbModToS(superclass)} at ${location}, use generic helper instead or set StateMachines::Machine.ignore_method_conflicts = true. Defining :state state machine on ${rbModToS(klass)}.\n`,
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
        park() {}
      };
      const superclass2: any = class extends superclass1 {
        park() {}
      };
      const klass: any = newClass(superclass2);
      const machine: any = new Machine(klass);
      machine.defineHelper("instance", "park", () => {});
      const location = rbObjMethod(superclass1.prototype, "park").sourceLocation()!.join(":");
      expect(stderr.string()).toEqual(
        `Instance method "park" is already defined in ${rbModToS(superclass1)} at ${location}, use generic helper instead or set StateMachines::Machine.ignore_method_conflicts = true. Defining :state state machine on ${rbModToS(klass)}.\n`,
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
          include(this, mod);
        }
        constructor() {
          this.initializeStateMachines?.();
        }
      };
      const machine: any = new Machine(klass);
      machine.defineHelper("instance", "park", () => {});
      const location = rbObjMethod(mod.prototype, "park").sourceLocation()!.join(":");
      expect(stderr.string()).toEqual(
        `Instance method "park" is already defined in ${rbModToS(mod)} at ${location}, use generic helper instead or set StateMachines::Machine.ignore_method_conflicts = true. Defining :state state machine on ${rbModToS(klass)}.\n`,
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
      include(klass, mod);
      machine.defineHelper("instance", "park", () => {});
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
        park() {}
      };
      const klass: any = newClass(superclass);
      const machine: any = new Machine(klass);
      machine.defineHelper("instance", "park", () => true);
      expect(stderr.string()).toEqual("");
      expect(await new klass().park()).toBeTruthy();
    } finally {
      Machine.ignoreMethodConflicts = false;
      restoreStderr();
    }
  });

  it("should define nonexistent methods", async () => {
    machine.defineHelper("instance", "park", () => false);
    expect(await object.park()).toBeFalsy();
  });

  it("should warn if defined multiple times", () => {
    try {
      stderr = captureStderr();
      machine.defineHelper("instance", "park", () => {});
      machine.defineHelper("instance", "park", () => {});
      expect(stderr.string()).toEqual(
        `Instance method "park" is already defined in ${rbModToS(klass)} :state instance helpers, use generic helper instead or set StateMachines::Machine.ignore_method_conflicts = true. Defining :state state machine on ${rbModToS(klass)}.\n`,
      );
    } finally {
      restoreStderr();
    }
  });

  it("should pass context as arguments", async () => {
    let helperArgs: any = null;
    machine.defineHelper("instance", "park", (...args: any[]) => {
      helperArgs = args;
    });
    await object.park();
    expect(helperArgs.length).toEqual(2);
    expect(helperArgs).toEqualRuby([machine, object]);
  });

  it("should pass method arguments through", async () => {
    let helperArgs: any = null;
    machine.defineHelper("instance", "park", (...args: any[]) => {
      helperArgs = args;
    });
    await object.park(1, 2, 3);
    expect(helperArgs.length).toEqual(5);
    expect(helperArgs).toEqualRuby([machine, object, 1, 2, 3]);
  });

  // PERMANENT-SKIP: packages/state-machines/CLAUDE.md, "Ruby-source strings are not evaluated"
  it.skip("should allow string evaluation", () => {});
});
