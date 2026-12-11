import { describe, expect, it } from "vitest";
import type { ApiManifest, ClassInfo, MethodInfo } from "@blazetrails/parity/types";
import {
  labelNamingShapes,
  nameShape,
  type RubyPairing,
  EXTENSION_IVARS,
} from "../../lib/api-compare/naming-shape.js";

const pairing = (methods: Record<string, boolean> = {}, ivars: string[] = []): RubyPairing => ({
  methods: new Map(Object.entries(methods)),
  ivars: new Set(ivars),
});

describe("labelNamingShapes on ruby-compat", () => {
  it("pairs a file with the vendored Ruby entity it ports", () => {
    const method = { name: "__getobj__", visibility: "public", params: [] } as MethodInfo;
    const ts = {
      source: "typescript",
      generatedAt: "",
      packages: {
        "ruby-compat": {
          classes: {
            "delegate.ts:Delegator": {
              name: "Delegator",
              file: "delegate.ts",
              includes: [],
              extends: [],
              instanceMethods: [method],
              classMethods: [],
            } as ClassInfo,
          },
          modules: {},
        },
      },
    } as unknown as ApiManifest;
    labelNamingShapes(ts, { source: "ruby", generatedAt: "", packages: {} });
    expect(method.shape).toBe("rails-underscore");
  });
});

describe("nameShape", () => {
  it("labels a receipted name that mirrors an ivar receipted-counterpart", () => {
    expect(
      nameShape(
        { name: "_newRecord", noRailsEquivalent: "PERMANENT" },
        pairing({}, ["new_record"]),
      ),
    ).toBe("receipted-counterpart");
  });

  it("labels a receipted name with no Ruby counterpart receipted", () => {
    expect(
      nameShape({ name: "_invented", noRailsEquivalent: "PERMANENT" }, pairing({}, ["new_record"])),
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

  it("labels a define_callbacks-generated runner rails-underscore", () => {
    expect(
      nameShape({ name: "_runValidateCallbacks" }, pairing({ define_model_callbacks: false })),
    ).toBe("rails-underscore");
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

  it("labels a Ruby constant kept in its Ruby spelling plain", () => {
    expect(nameShape({ name: "Racc_arg", isStatic: true }, pairing())).toBe("plain");
    expect(nameShape({ name: "MAX_LENGTH", isStatic: true }, pairing())).toBe("plain");
    expect(nameShape({ name: "Is_valid" }, pairing())).toBe("snake");
    expect(nameShape({ name: "MAX_LENGTH" }, pairing())).toBe("plain");
  });

  it("pairs a C extension's rb_ivar_set ivar from EXTENSION_IVARS", () => {
    expect(EXTENSION_IVARS["pg/connection.ts"]?.ivars).toContain("iopts_for_reset");
    expect(
      nameShape(
        { name: "_ioptsForReset" },
        pairing({}, [...EXTENSION_IVARS["pg/connection.ts"].ivars!]),
      ),
    ).toBe("ivar");
  });

  it("labels a declared column attribute reader plain, and a snake_case method still snake", () => {
    expect(nameShape({ name: "first_name", attributeReader: true }, pairing())).toBe("plain");
    expect(nameShape({ name: "first_name" }, pairing())).toBe("snake");
  });

  it("labels an ivar whose field name is a same-named Rails method's one underscore deeper", () => {
    const ruby = pairing({ _returning_columns_for_insert: false }, [
      "_returning_columns_for_insert",
      "_reflections",
    ]);
    expect(nameShape({ name: "__returningColumnsForInsert" }, ruby)).toBe("ivar");
    expect(nameShape({ name: "__reflections" }, ruby)).toBe("invented");
  });

  it("labels a static mirror of a class-side ivar ivar", () => {
    const ruby = {
      methods: new Map(),
      ivars: new Set<string>(),
      classIvars: new Set(["columns_hash"]),
    };
    expect(nameShape({ name: "_columnsHash", isStatic: true }, ruby)).toBe("ivar");
    expect(nameShape({ name: "_columnsHash" }, ruby)).toBe("invented");
  });

  it("labels a module object's member mirroring the module's own ivar or cvar ivar", () => {
    const ruby = {
      methods: new Map(),
      ivars: new Set<string>(),
      moduleIvars: new Set(["delivery_interceptors"]),
    };
    expect(nameShape({ name: "_deliveryInterceptors" }, ruby)).toBe("ivar");
    expect(nameShape({ name: "_other" }, ruby)).toBe("invented");
  });

  it("pairs a bodyless member with a package underscore class_attribute, and no other declaration", () => {
    const ruby = {
      methods: new Map(),
      ivars: new Set<string>(),
      underscores: new Set(["_queue_adapter"]),
    };
    expect(nameShape({ name: "_queueAdapter", bodyless: true }, ruby)).toBe("rails-underscore");
    expect(nameShape({ name: "_queueAdapter" }, ruby)).toBe("invented");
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

  it("pairs the ivar a class's attr_reader reads", () => {
    const ruby = {
      packages: {
        pagy: {
          classes: { Pagy: klass("pagy.rb", [method("limit", { reader: true })]) },
          modules: {},
        },
      },
    } as unknown as ApiManifest;
    const pagy = klass("pagy.ts", [method("_limit"), method("_other")]);
    const ts = {
      packages: { pagy: { classes: { Pagy: pagy }, modules: {} } },
    } as unknown as ApiManifest;
    labelNamingShapes(ts, ruby);
    expect(pagy.instanceMethods.map((m) => m.shape)).toEqual(["ivar", "invented"]);
  });

  it("pairs a subclass or mixin ivar only where a reader of that name sits in the hierarchy", () => {
    const offset = klass(
      "pagy/classes/offset/offset.rb",
      [method("count", { reader: true })],
      ["count", "unread"],
    );
    (offset as { superclass?: string; includes: string[] }).superclass = "Pagy";
    (offset as { includes: string[] }).includes = ["Pagy::Shiftable"];
    const ruby = {
      packages: {
        pagy: {
          classes: {
            Pagy: klass("pagy.rb", []),
            "Pagy::Offset": offset,
          },
          modules: {
            "Pagy::Shiftable": klass(
              "pagy/modules/abilities/shiftable.rb",
              [method("previous", { reader: true })],
              ["previous"],
            ),
          },
        },
      },
    } as unknown as ApiManifest;
    const pagy = klass("pagy.ts", [method("_count"), method("_previous"), method("_unread")]);
    const ts = {
      packages: { pagy: { classes: { Pagy: pagy }, modules: {} } },
    } as unknown as ApiManifest;
    labelNamingShapes(ts, ruby);
    expect(pagy.instanceMethods.map((m) => m.shape)).toEqual(["ivar", "ivar", "invented"]);
  });

  it("pairs a C extension's methods and Hash keys from EXTENSION_IVARS", () => {
    const parts = klass("date.ts", [method("_comp", { bodyless: true }), method("_other")]);
    const date = klass("date.ts", []);
    (date as { classMethods: MethodInfo[] }).classMethods = [
      method("_parse", { isStatic: true }),
      method("_comp", { isStatic: true }),
    ];
    const ruby = {
      packages: { date: { classes: { Date: klass("date.rb", []) }, modules: {} } },
    } as unknown as ApiManifest;
    const ts = {
      packages: { date: { classes: { Date: date }, modules: { DateParts: parts } } },
    } as unknown as ApiManifest;
    labelNamingShapes(ts, ruby);
    expect(parts.instanceMethods.map((m) => m.shape)).toEqual(["rails-underscore", "invented"]);
    expect(date.classMethods.map((m) => m.shape)).toEqual(["rails-underscore", "invented"]);
  });

  it("pairs a bodiless option key a paired body reads, and no other declaration", () => {
    const ruby = {
      packages: {
        activerecord: {
          classes: {
            "ActiveRecord::TableDefinition": klass("schema_definitions.rb", [
              method("create_column_definition", {
                option_keys: ["_skip_validate_options"],
                callArgs: [
                  {
                    name: "except",
                    args: ["sym:_uses_legacy_name"],
                    flags: [],
                    recv: "id:options",
                  },
                  { name: "include?", args: ["sym:_other"], flags: [], recv: "call:methods" },
                ],
              }),
            ]),
          },
          modules: {},
        },
      },
    } as unknown as ApiManifest;
    const options = klass("schema-definitions.ts", [
      method("_skipValidateOptions", { bodyless: true }),
      method("_usesLegacyName", { bodyless: true }),
      method("_skipValidateOptions"),
      method("_other", { bodyless: true }),
    ]);
    const ts = {
      packages: {
        activerecord: {
          classes: {},
          modules: { "schema-definitions.ts:ColumnOptions": options },
        },
      },
    } as unknown as ApiManifest;
    labelNamingShapes(ts, ruby);
    expect(options.instanceMethods.map((m) => m.shape)).toEqual([
      "rails-underscore",
      "rails-underscore",
      "invented",
      "invented",
    ]);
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

  describe("pairs a host interface through the Ruby class that includes its module", () => {
    const label = (): MethodInfo[] => {
      const base = klass("base.rb", [], []);
      (base as { includes: string[] }).includes = ["Core", "AttributeMethods"];
      const attributeMethods = klass("attribute_methods.rb", []);
      (attributeMethods as { includes: string[] }).includes = ["Read", "Write", "PrimaryKey"];
      const ruby = {
        packages: {
          activerecord: {
            classes: { "ActiveRecord::Base": base },
            modules: {
              "ActiveRecord::Core": klass("core.rb", [], ["attributes"]),
              "ActiveRecord::AttributeMethods": attributeMethods,
              "ActiveRecord::AttributeMethods::Read": klass("attribute_methods/read.rb", [
                method("_read_attribute"),
              ]),
              "ActiveRecord::AttributeMethods::Write": klass("attribute_methods/write.rb", [
                method("_write_attribute"),
              ]),
              "ActiveRecord::AttributeMethods::PrimaryKey": klass(
                "attribute_methods/primary_key.rb",
                [],
              ),
            },
          },
        },
      } as unknown as ApiManifest;
      const host = klass("attribute-methods/primary-key.ts", [
        method("_readAttribute"),
        method("_writeAttribute"),
        method("_attributes"),
        method("_invented"),
      ]);
      const ts = {
        packages: { activerecord: { classes: {}, modules: { PrimaryKeyRecord: host } } },
      } as unknown as ApiManifest;
      labelNamingShapes(ts, ruby);
      return host.instanceMethods;
    };

    it("labels _readAttribute rails-underscore", () => {
      expect(label()[0].shape).toBe("rails-underscore");
    });

    it("labels _writeAttribute rails-underscore", () => {
      expect(label()[1].shape).toBe("rails-underscore");
    });

    it("labels _attributes ivar", () => {
      expect(label()[2].shape).toBe("ivar");
    });

    it("still labels a name no ancestor defines invented", () => {
      expect(label()[3].shape).toBe("invented");
    });
  });

  const labelOne = (
    rubyPackages: Record<string, unknown>,
    tsFile: string,
    tsName: string,
    decl: MethodInfo,
  ): string | undefined => {
    const host = klass(tsFile, [decl]);
    const ts = {
      packages: { pkg: { classes: { [`${tsFile}:${tsName}`]: host }, modules: {} } },
    } as unknown as ApiManifest;
    labelNamingShapes(ts, { packages: rubyPackages } as unknown as ApiManifest);
    return decl.shape;
  };

  it("pairs a method of a module the paired class extends", () => {
    const base = klass("validations.rb", []);
    (base as { extends: string[] }).extends = ["Callbacks"];
    const ruby = {
      pkg: {
        classes: {},
        modules: {
          Validations: base,
          Callbacks: klass("callbacks.rb", [method("_define_before_model_callback")]),
        },
      },
    };
    expect(
      labelOne(ruby, "validations.ts", "Validations", method("_defineBeforeModelCallback")),
    ).toBe("rails-underscore");
  });

  it("pairs a concern's ClassMethods host with the concern's ivars", () => {
    const ruby = {
      pkg: {
        classes: {},
        modules: {
          Reporting: klass("reporting.rb", [], ["silence_counter"]),
          "Reporting::ClassMethods": klass("reporting.rb", []),
        },
      },
    };
    expect(
      labelOne(
        ruby,
        "reporting.ts",
        "ReportingHost",
        method("_silenceCounter", { internal: true }),
      ),
    ).toBe("ivar");
  });

  it("pairs a host interface with the ivars append_features sets on the includer", () => {
    const definition = klass("timezone_index_definition.rb", []);
    (definition as { classIvars: string[] }).classIvars = ["timezones"];
    const ruby = { pkg: { classes: {}, modules: { TimezoneIndexDefinition: definition } } };
    const label = (tsName: string) =>
      labelOne(ruby, "timezone-index-definition.ts", tsName, method("_timezones"));
    expect(label("TimezoneIndexDefinitionHost")).toBe("ivar");
    expect(label("TimezoneIndexDefinition")).toBe("invented");
  });

  it("does not pair a host interface with the class-level ivars of the class that includes it", () => {
    const index = klass("timezone_index.rb", []);
    (index as { includes: string[]; classIvars: string[] }).includes = ["TimezoneIndexDefinition"];
    (index as { classIvars: string[] }).classIvars = ["instance"];
    const ruby = {
      pkg: {
        classes: { TimezoneIndex: index },
        modules: { TimezoneIndexDefinition: klass("timezone_index_definition.rb", []) },
      },
    };
    expect(
      labelOne(
        ruby,
        "timezone-index-definition.ts",
        "TimezoneIndexDefinitionHost",
        method("_instance"),
      ),
    ).toBe("invented");
  });

  it("pairs a host interface with a host class that includes it from another gem", () => {
    const base = klass("base.rb", []);
    (base as { includes: string[] }).includes = ["ActionView::Rendering", "Rendering"];
    const ruby = {
      pkg: { classes: {}, modules: { "ActionView::Rendering": klass("rendering.rb", []) } },
      other: {
        classes: { "ActionController::Base": base },
        modules: {
          "ActionController::Rendering": klass("metal/rendering.rb", [method("_process_options")]),
        },
      },
    };
    expect(labelOne(ruby, "rendering.ts", "RenderToBodyHost", method("_processOptions"))).toBe(
      "rails-underscore",
    );
  });

  it("resolves an ancestor defined in another gem, with its `@_ivar`", () => {
    const base = klass("generators/base.rb", []);
    (base as { superclass: string }).superclass = "Thor::Group";
    const group = klass("group.rb", []);
    (group as { includes: string[] }).includes = ["Thor::Actions"];
    const ruby = {
      pkg: { classes: { "Rails::Generators::Base": base }, modules: {} },
      thor: {
        classes: { "Thor::Group": group },
        modules: { "Thor::Actions": klass("actions.rb", [], ["_source_paths"]) },
      },
    };
    expect(labelOne(ruby, "generators/base.ts", "Base", method("_sourcePaths"))).toBe("ivar");
  });

  it("labels a callback runner rails-underscore only on a host with run_callbacks", () => {
    const withCallbacks = {
      pkg: { classes: {}, modules: { Model: klass("model.rb", [method("run_callbacks")]) } },
    };
    const without = { pkg: { classes: {}, modules: { Model: klass("model.rb", []) } } };
    expect(labelOne(withCallbacks, "model.ts", "Model", method("_runSaveCallbacks"))).toBe(
      "rails-underscore",
    );
    expect(labelOne(without, "model.ts", "Model", method("_runSaveCallbacks"))).toBe("invented");
  });
});

describe("VENDORED_RUBY_PAIRINGS", () => {
  it("labels a hidden MRI ivar of a ruby-compat class ivar", () => {
    const decl = method("_errorBytes", { internal: true });
    const ts = {
      packages: {
        "ruby-compat": {
          classes: {
            "invalid-byte-sequence-error.ts:InvalidByteSequenceError": klass(
              "invalid-byte-sequence-error.ts",
              [decl],
            ),
          },
          modules: {},
        },
      },
    } as unknown as ApiManifest;
    labelNamingShapes(ts, { packages: {} } as unknown as ApiManifest);
    expect(decl.shape).toBe("ivar");
  });
});
