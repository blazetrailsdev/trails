import { describe, expect, it } from "vitest";
import {
  TopLevel as ClasspathTopLevel,
  classPathMismatches,
  defineConstants,
  isClassPathPending,
} from "../lib/classpath.js";
import { ArgumentError } from "../lib/argument-error.js";
import { RuntimeError } from "../lib/runtime-error.js";
import { TopLevel, rbModName, rbModToS } from "../lib/object.js";
import { rbPathToClass } from "../lib/variable.js";
import { constSet } from "../lib/include.js";
import { constGet } from "../lib/index.js";
import { NameError } from "../lib/name-error.js";

describe("rbModName over the generated class-path table", () => {
  it("answers a generated path", () => {
    class Generated {}
    defineConstants([[() => ({ Generated }), "Generated", "Outer::Inner::Generated"]]);
    expect(rbModName(Generated)).toBe("Outer::Inner::Generated");
    expect(rbModToS(Generated)).toBe("Outer::Inner::Generated");
    expect(rbPathToClass("Outer::Inner::Generated")).toBe(Generated);
  });

  it("reads a thunked namespace at lookup, not at registration", () => {
    class Lazy {}
    defineConstants([[() => namespace, "Lazy", "ThunkedRow::Lazy"]]);
    const namespace = { Lazy };
    expect(rbModName(Lazy)).toBe("ThunkedRow::Lazy");
    expect(rbPathToClass("ThunkedRow::Lazy")).toBe(Lazy);
  });

  it("answers a generated namespace-member row, and the namespace itself", () => {
    class Member {}
    const namespace = { Member };
    defineConstants([
      [() => namespace, "Member", "RowNamespace::Member"],
      [() => namespace, null, "RowNamespace"],
    ]);
    expect(rbModName(Member)).toBe("RowNamespace::Member");
    expect(rbPathToClass("RowNamespace")).toBe(namespace);
  });

  it("answers a generated row naming a nested member", () => {
    class Nested {}
    const namespace = { Owner: { Nested } };
    defineConstants([[() => namespace, "Owner.Nested", "RowNested::Owner::Nested"]]);
    expect(rbModName(Nested)).toBe("RowNested::Owner::Nested");
  });

  it("constGet resolves a generated row, and a row in TDZ misses", () => {
    class Outer {}
    class Resolved {}
    defineConstants([
      [() => ({ Outer }), "Outer", "ConstGetOuter"],
      [() => ({ Resolved }), "Resolved", "ConstGetOuter::Resolved"],
      [
        () => ({
          get ConstGetTdz(): unknown {
            throw new ReferenceError("Cannot access before initialization");
          },
        }),
        "ConstGetTdz",
        "ConstGetTdz",
      ],
    ]);
    expect(constGet(Object, "ConstGetOuter::Resolved")).toBe(Resolved);
    expect(() => constGet(Object, "ConstGetTdz")).toThrow(NameError);
  });

  it("constGet reads the receiver's own constant ahead of a top-level one of the same name", () => {
    const OwnTool = { name: "ConstGetHost::ConstGetShadowed::Tool" };
    const Own = { name: "ConstGetShadowed", Tool: OwnTool };
    const Outer = { name: "ConstGetHost", ConstGetShadowed: Own };
    (TopLevel as Record<string, unknown>).ConstGetShadowed = { name: "top" };
    try {
      expect(constGet(Outer, "ConstGetShadowed")).toBe(Own);
      expect(constGet(Outer, "ConstGetShadowed::Tool")).toBe(OwnTool);
    } finally {
      delete (TopLevel as Record<string, unknown>).ConstGetShadowed;
    }
  });

  it("constGet raises NameError for a row whose namespace has no seat", () => {
    class Leaf {}
    defineConstants([[() => ({ Leaf }), "Leaf", "ConstGetUnseated::Leaf"]]);
    expect(() => constGet(Object, "ConstGetUnseated::Leaf")).toThrow(
      "uninitialized constant ConstGetUnseated",
    );
  });

  it("answers a const_set-bound path ahead of the generated one", () => {
    const Owner = class Owner {};
    class Seated {}
    constSet(Owner, "Seated", Seated);
    defineConstants([[() => ({ Seated }), "Seated", "Elsewhere::Seated"]]);
    expect(rbModName(Seated)).toBe("Owner::Seated");
    expect(classPathMismatches()).toContainEqual(["Owner::Seated", "Elsewhere::Seated"]);
  });

  it("answers klass.name for an unseated class", () => {
    class Unseated {}
    expect(rbModName(Unseated)).toBe("Unseated");
  });

  it("answers null for an anonymous class", () => {
    expect(rbModName((() => class {})())).toBeNull();
  });

  it("retries a thunk still in TDZ on the next registration, not on every lookup", () => {
    let reads = 0;
    defineConstants([
      [
        () => ({
          get Later(): unknown {
            reads++;
            return Later;
          },
        }),
        "Later",
        "Deferred::Later",
      ],
    ]);
    class Probe {}
    expect(rbModName(Probe)).toBe("Probe");
    expect(rbModName(Probe)).toBe("Probe");
    expect(reads).toBe(1);
    class Later {}
    expect(rbModName(Later)).toBe("Deferred::Later");
  });

  it("resolves another class's pending entry on the next registration", () => {
    defineConstants([
      [
        () => ({
          get Actual(): unknown {
            return Actual;
          },
        }),
        "Actual",
        "Deferred::Swept",
      ],
    ]);
    class Probe {}
    expect(rbModName(Probe)).toBe("Probe");
    class Actual {}
    expect(rbModName(Actual)).toBe("Actual");
    defineConstants([[() => ({ Other: class {} }), "Other", "Deferred::Other"]]);
    expect(rbModName(Actual)).toBe("Deferred::Swept");
  });

  it("reports a thunk still unresolved when the check runs", () => {
    defineConstants([
      [
        () => ({
          get Never(): unknown {
            throw new ReferenceError("Cannot access 'Never' before initialization");
          },
        }),
        "Never",
        "Deferred::Never",
      ],
    ]);
    expect(classPathMismatches()).toContainEqual(["<unresolved>", "Deferred::Never"]);
  });

  it("resolves a plain-object module whose row was in TDZ at the first lookup", () => {
    defineConstants([
      [
        () => ({
          get LateModule(): unknown {
            return LateModule;
          },
        }),
        "LateModule",
        "Deferred::LateModule",
      ],
    ]);
    class Probe {}
    expect(rbModName(Probe)).toBe("Probe");
    const LateModule = {};
    expect(rbModName(LateModule)).toBe("Deferred::LateModule");
  });

  it("seats a plain-object module", () => {
    const Mod = {};
    defineConstants([[() => ({ Mod }), "Mod", "Outer::PlainModule"]]);
    expect(rbModName(Mod)).toBe("Outer::PlainModule");
    expect(rbPathToClass("Outer::PlainModule")).toBe(Mod);
  });

  it("walks the constant path before reading the generated table", () => {
    class Inner {}
    class Rebound {}
    const Walked = { Inner: Rebound };
    (TopLevel as Record<string, unknown>).Walked = Walked;
    defineConstants([[() => ({ Inner }), "Inner", "Walked::Inner"]]);
    expect(rbPathToClass("Walked::Inner")).toBe(Rebound);
    delete (TopLevel as Record<string, unknown>).Walked;
  });
});

describe("TopLevel", () => {
  it("is the table classpath.ts defines and object.ts re-exports", () => {
    expect(ClasspathTopLevel).toBe(TopLevel);
  });

  it("holds ArgumentError and RuntimeError seated by their own modules", () => {
    expect(TopLevel.ArgumentError).toBe(ArgumentError);
    expect(TopLevel.RuntimeError).toBe(RuntimeError);
  });
});

describe("constSet over a class with nested classes", () => {
  it("names a class held in a capitalised static, at any depth", () => {
    class NestOuterPolicy {
      static Scope = class {
        static Row = class {};
      };
    }
    constSet(TopLevel, "NestOuterPolicy", NestOuterPolicy);
    expect(rbModName(NestOuterPolicy.Scope)).toBe("NestOuterPolicy::Scope");
    expect(rbModName(NestOuterPolicy.Scope.Row)).toBe("NestOuterPolicy::Scope::Row");
    expect(constGet(Object, "NestOuterPolicy::Scope")).toBe(NestOuterPolicy.Scope);
  });

  it("keeps the first owner's name for an inherited static", () => {
    class NestBasePolicy {
      static Scope = class {};
    }
    class NestChildPolicy extends NestBasePolicy {}
    constSet(TopLevel, "NestBasePolicy", NestBasePolicy);
    constSet(TopLevel, "NestChildPolicy", NestChildPolicy);
    expect(rbModName(NestChildPolicy.Scope)).toBe("NestBasePolicy::Scope");
  });

  it("leaves an aliased class under another property name alone", () => {
    class NestAliased {}
    class NestAliasPolicy {
      static Model = NestAliased;
      static Date = Date;
    }
    constSet(TopLevel, "NestAliasPolicy", NestAliasPolicy);
    expect(rbModName(NestAliased)).toBe("NestAliased");
    expect(rbModName(Date)).toBe("Date");
  });

  it("lets a later seat of an aliased class replace the nested name", () => {
    class NestPost {}
    class NestSamePolicy {
      static NestPost = NestPost;
    }
    constSet(TopLevel, "NestSamePolicy", NestSamePolicy);
    expect(rbModName(NestPost)).toBe("NestSamePolicy::NestPost");
    constSet(TopLevel, "NestPost", NestPost);
    expect(rbModName(NestPost)).toBe("NestPost");
  });

  it("leaves an aliased class that is already seated alone", () => {
    class NestSeated {}
    class NestAfterPolicy {
      static Model = NestSeated;
      static NestSeated = NestSeated;
    }
    constSet(TopLevel, "NestSeated", NestSeated);
    constSet(TopLevel, "NestAfterPolicy", NestAfterPolicy);
    expect(rbModName(NestSeated)).toBe("NestSeated");
  });

  it("re-paths a nested class when an unnamed owner is named", () => {
    const Inner = class {
      static Scope = class {};
    };
    const nestOwner = (() => class {})();
    constSet(nestOwner, "Inner", Inner);
    expect(rbModName(Inner.Scope)).toMatch(/^#<Class:.*>::Inner::Scope$/);
    constSet(TopLevel, "NestInner", Inner);
    expect(rbModName(Inner.Scope)).toBe("NestInner::Scope");
  });

  it("does not call a static getter", () => {
    class NestGetterPolicy {
      static get Scope(): unknown {
        throw new RuntimeError("read");
      }
    }
    expect(() => constSet(TopLevel, "NestGetterPolicy", NestGetterPolicy)).not.toThrow();
  });
});

describe("isClassPathPending", () => {
  it("is false for a named class that shares its short name with a pending path", () => {
    const pending: { PendingNamesake?: unknown } = {};
    defineConstants([[() => pending, "PendingNamesake", "PendingOwner::PendingNamesake"]]);
    const Named = class PendingNamesake {};
    const Unnamed = class PendingNamesake {};
    constSet(TopLevel, "PendingNamesake", Named);

    expect(isClassPathPending(Named)).toBe(false);
    expect(isClassPathPending(Unnamed)).toBe(true);

    pending.PendingNamesake = Unnamed;
    expect(isClassPathPending(Unnamed)).toBe(false);
    expect(rbModName(Unnamed)).toBe("PendingOwner::PendingNamesake");
  });
});
