import { describe, expect, it } from "vitest";
import type { ApiManifest, ClassInfo, MethodInfo } from "@blazetrails/parity/types";
import { labelNamingShapes, nameShape, type RubyPairing } from "./naming-shape.js";

const pairing = (methods: Record<string, boolean> = {}, ivars: string[] = []): RubyPairing => ({
  methods: new Map(Object.entries(methods)),
  ivars: new Set(ivars),
});

describe("nameShape", () => {
  it("labels a receipted name receipted, even when it mirrors an ivar", () => {
    expect(
      nameShape(
        { name: "_newRecord", noRailsEquivalent: "PERMANENT" },
        pairing({}, ["new_record"]),
      ),
    ).toBe("receipted");
  });

  it("labels a Rails `_name` that is also an ivar name rails-underscore", () => {
    expect(
      nameShape({ name: "_reflection" }, pairing({ _reflection: false }, ["_reflection"])),
    ).toBe("rails-underscore");
  });

  it("pairs a bang Rails underscore name through rails-api.json", () => {
    expect(nameShape({ name: "_createBang" }, pairing({ "_create!": false }))).toBe(
      "rails-underscore",
    );
  });

  it("labels an ivar mirror of the paired class ivar", () => {
    expect(nameShape({ name: "_newRecord" }, pairing({}, ["new_record"]))).toBe("ivar");
  });

  it("labels the helper spelling of a Ruby private method private-helper", () => {
    expect(nameShape({ name: "_convertValue" }, pairing({ convert_value: true }))).toBe(
      "private-helper",
    );
  });

  it("labels the `_` fallback of a public Ruby method invented", () => {
    expect(nameShape({ name: "_convertValue" }, pairing({ convert_value: false }))).toBe(
      "invented",
    );
  });

  it("labels a Q-suffixed predicate q-suffix", () => {
    expect(nameShape({ name: "persistedQ" }, pairing({ "persisted?": false }))).toBe("q-suffix");
    expect(nameShape({ name: "fooQ" }, pairing())).toBe("plain");
    expect(
      nameShape({ name: "persistedQ" }, { ...pairing(), predicates: new Set(["persisted?"]) }),
    ).toBe("q-suffix");
  });

  it("labels a quoted predicate member quoted-predicate", () => {
    expect(nameShape({ name: "info?" }, pairing({ "info?": false }))).toBe("quoted-predicate");
  });

  it("labels JS protocol members js-protocol, but not then", () => {
    expect(nameShape({ name: "valueOf" }, pairing())).toBe("js-protocol");
    expect(nameShape({ name: "toJSON" }, pairing())).toBe("js-protocol");
    expect(nameShape({ name: "[Symbol.iterator]" }, pairing())).toBe("js-protocol");
    expect(nameShape({ name: "call", isStatic: true }, pairing())).toBe("js-protocol");
    expect(nameShape({ name: "call" }, pairing())).toBe("plain");
    expect(nameShape({ name: "then" }, pairing())).toBe("plain");
  });

  it("labels a JS protocol name that pairs with a Ruby method plain, as a ported method", () => {
    expect(nameShape({ name: "call", isStatic: true }, pairing({ call: false }))).toBe("plain");
    expect(nameShape({ name: "toJSON" }, pairing({ to_json: false }))).toBe("plain");
  });

  it("labels snake_case declaration names snake", () => {
    expect(nameShape({ name: "find_by" }, pairing())).toBe("snake");
    expect(nameShape({ name: "findBy" }, pairing())).toBe("plain");
  });
});

const method = (name: string, extra: Partial<MethodInfo> = {}): MethodInfo => ({
  name,
  visibility: "public",
  params: [],
  ...extra,
});

const klass = (file: string, instanceMethods: MethodInfo[], ivars?: string[]): ClassInfo =>
  ({
    file,
    includes: [],
    extends: [],
    instanceMethods,
    classMethods: [],
    ...(ivars ? { ivars } : {}),
  }) as unknown as ClassInfo;

describe("labelNamingShapes", () => {
  it("looks ivars up on the paired class only", () => {
    const ruby: ApiManifest = {
      packages: {
        activerecord: {
          classes: {
            "ActiveRecord::Core": klass("core.rb", [], ["new_record"]),
            "ActiveRecord::Other": klass("core.rb", [], ["readonly"]),
          },
          modules: {},
        },
      },
    } as unknown as ApiManifest;
    const core = klass("core.ts", [method("_newRecord"), method("_readonly")]);
    const ts = {
      packages: { activerecord: { classes: { Core: core }, modules: {} } },
    } as unknown as ApiManifest;
    labelNamingShapes(ts, ruby);
    expect(core.instanceMethods.map((m) => m.shape)).toEqual(["ivar", "invented"]);
  });

  it("reads ivars set by an included module's ClassMethods", () => {
    const base = klass("base.rb", []);
    (base as { includes: string[] }).includes = ["ModelSchema"];
    const ruby = {
      packages: {
        activerecord: {
          classes: { "ActiveRecord::Base": base },
          modules: {
            "ActiveRecord::ModelSchema": klass("model_schema.rb", []),
            "ActiveRecord::ModelSchema::ClassMethods": klass("model_schema.rb", [], ["table_name"]),
          },
        },
      },
    } as unknown as ApiManifest;
    const tsBase = klass("base.ts", [method("_tableName")]);
    const ts = {
      packages: { activerecord: { classes: { "base.ts:Base": tsBase }, modules: {} } },
    } as unknown as ApiManifest;
    labelNamingShapes(ts, ruby);
    expect(tsBase.instanceMethods[0].shape).toBe("ivar");
  });
});
