import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

const HERE = __dirname;

// The Ruby extractor is exercised through its real Ripper parser (shelled out)
// so the test pins the exact production behavior, not a re-implementation. The
// script guards its env-dependent setup and auto-run behind
// `__FILE__ == $PROGRAM_NAME`, so it is safe to `require_relative` here and
// drive ApiExtractor directly.
// Every case here shells out to a real `ruby` process through Ripper, so a case
// costs a process spawn plus parse (~300-500ms locally) rather than the
// microseconds vitest's default 5s timeout is tuned for. On a loaded 4-vCPU CI
// runner that budget is thin enough to lose the race — it has timed out on a
// case whose assertions were never reached — so the whole subprocess-driven
// describe gets a wider one.
const RUBY_SUBPROCESS_TIMEOUT_MS = 30_000;

describe("Ruby extractor body call capture", { timeout: RUBY_SUBPROCESS_TIMEOUT_MS }, () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  // Returns a map of "<fqn>#<method>" -> the named method_info array for the
  // given fixtures.
  function rubyField(
    fixtures: Record<string, string>,
    field: string,
    kind: "classes" | "modules" = "classes",
  ): Record<string, string[] | undefined> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "calls-rb-"));
    try {
      for (const [rel, src] of Object.entries(fixtures)) {
        const p = path.join(dir, rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, src);
      }
      const rels = JSON.stringify(Object.keys(fixtures));
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        JSON.parse(${JSON.stringify(rels)}).each do |rel|
          ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)})
        end
        ex.send(:finish_forwarded_class_eval_macros)
        out = {}
        ex.${kind}.each do |fqn, info|
          (info[:instanceMethods] + info[:classMethods]).each do |m|
            out["#{fqn}##{m[:name]}"] = m[${JSON.stringify(field)}.to_sym]
          end
        end
        puts JSON.generate(out)
      `;
      const stdout = execFileSync("ruby", ["-e", driver], { encoding: "utf-8" });
      return JSON.parse(stdout);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  function rubyCalls(fixtures: Record<string, string>): Record<string, string[] | undefined> {
    return rubyField(fixtures, "calls");
  }

  it("stops at a top-level defined? guard that returns, keeping the guarded definition", () => {
    const r = rubyCalls({
      "parser.rb": [
        "if defined?(Prism)",
        "  class Parser",
        "    def definition_for; prism_parse; end",
        "  end",
        "  return",
        "end",
        "class Parser",
        "  def definition_for; ripper_parse; end",
        "end",
      ].join("\n"),
    });
    expect(r["Parser#definition_for"]).toContain("prism_parse");
    expect(r["Parser#definition_for"]).not.toContain("ripper_parse");
  });

  it("walks past a top-level defined? guard that does not return", () => {
    const r = rubyCalls({
      "parser.rb": [
        "if defined?(Prism)",
        '  require "prism"',
        "end",
        "class Parser",
        "  def definition_for; ripper_parse; end",
        "end",
      ].join("\n"),
    });
    expect(r["Parser#definition_for"]).toContain("ripper_parse");
  });

  it("records the opener of a string default that is not double-quoted", () => {
    const r = rubyField(
      {
        "quoted.rb": [
          "class Foo",
          "  def like(double = \"\\\\\", single = '\\s', percent = %q(a\\)b), upper = %Q(\\s), plain = 'x')",
          "  end",
          "",
          "  def here(raw = <<~'EOS', cooked = <<~EOS, sym = :\"a\\n\", after = '\\d')",
          "    a\\nb",
          "  EOS",
          "    c\\nd",
          "  EOS",
          "  end",
          "end",
          "",
        ].join("\n"),
      },
      "params",
    ) as unknown as Record<string, { name: string; literal: { opener?: string } }[]>;
    const openers = (key: string) => r[key].map((p) => [p.name, p.literal.opener]);
    expect(openers("Foo#like")).toEqual([
      ["double", undefined],
      ["single", "'"],
      ["percent", "%q("],
      ["upper", undefined],
      ["plain", undefined],
    ]);
    expect(openers("Foo#here")).toEqual([
      ["raw", "<<~'EOS'"],
      ["cooked", undefined],
      ["sym", undefined],
      ["after", "'"],
    ]);
  });

  // Class fqn -> the module names recorded as `includes` on it.
  function rubyIncludes(
    fixtures: Record<string, string>,
    edge = "includes",
  ): Record<string, string[]> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "includes-rb-"));
    try {
      for (const [rel, src] of Object.entries(fixtures)) {
        const p = path.join(dir, rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, src);
      }
      const rels = JSON.stringify(Object.keys(fixtures));
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        JSON.parse(${JSON.stringify(rels)}).each do |rel|
          ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)})
        end
        out = {}
        ex.classes.merge(ex.modules).each { |fqn, info| out[fqn] = normalize_class_info(info)[${JSON.stringify(edge)}.to_sym] }
        puts JSON.generate(out)
      `;
      return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("records the ivars each class's instance-side def bodies assign", () => {
    const ivars = rubyIncludes(
      {
        "core.rb": `
          module Core
            def init_internals
              @new_record = true
              @readonly ||= false
              @a, @b = 1, 2
              instance_variable_set(:@strict_loading_mode, :all)
              self.instance_variable_set(:@c, 1)
              other.instance_variable_set(:@not_mine, 1)
              x = @read_only_not_assigned
            end
            def self.klass_level
              @class_ivar = 1
            end
          end
          class Other
            def initialize; @other = 1; end
          end
          module Concern
            attr_writer :w
            attr_accessor :acc
            attr_internal :internal
            attr_reader :only_read
            included do
              def from_included; @inc = 1; end
            end
            define_method(:dm) { @dm = 1 }
            def strings
              instance_variable_set(:"@dsym", 1)
              instance_variable_set("@str", 1)
              instance_variable_set("@#{x}", 1)
            end
          end
        `,
      },
      "ivars",
    );
    expect(ivars["Core"]).toEqual(["a", "b", "c", "new_record", "readonly", "strict_loading_mode"]);
    expect(ivars["Other"]).toEqual(["other"]);
    expect(ivars["Concern"]).toEqual(["_internal", "acc", "dm", "dsym", "inc", "str", "w"]);
  });

  it("records the class-side ivars under classIvars", () => {
    const classIvars = rubyIncludes(
      {
        "model_schema.rb": `
          module ModelSchema
            def self.defs_level; @defs = 1; end
            class << self
              attr_accessor :sclass_acc
              attr_internal_writer :sclass_internal
              def in_sclass; @in_sclass ||= 1; end
            end
            singleton_class.attr_writer :singleton_w
            define_singleton_method(:dsm) { @dsm = 1 }
            def instance_side; @instance_side = 1; end
            module ClassMethods
              def table_name; @table_name ||= 1; end
            end
          end
        `,
      },
      "classIvars",
    );
    expect(classIvars["ModelSchema"]).toEqual([
      "_sclass_internal",
      "defs",
      "dsm",
      "in_sclass",
      "sclass_acc",
      "singleton_w",
    ]);
    expect(classIvars["ModelSchema::ClassMethods"] ?? null).toBeNull();
  });

  it("records an ivar a class body assigns under classIvars", () => {
    const classIvars = rubyIncludes(
      {
        "lookup_context.rb": `
          class DetailsKey
            @details_keys = Concurrent::Map.new
            @digest_cache ||= Concurrent::Map.new
            def instance_side; @instance_side = 1; end
          end
        `,
      },
      "classIvars",
    );
    expect(classIvars["DetailsKey"]).toEqual(["details_keys", "digest_cache"]);
  });

  it("records a class variable a method assigns under classIvars", () => {
    const classIvars = rubyIncludes(
      {
        "railtie/configuration.rb": `
          class Configuration
            def eager_load_namespaces; @@eager_load_namespaces ||= []; end
            def app_generators; @@app_generators ||= 1; @instance_side = 1; end
          end
        `,
      },
      "classIvars",
    );
    expect(classIvars["Configuration"]).toEqual(["app_generators", "eager_load_namespaces"]);
  });

  it("records a class variable a module body assigns under classIvars", () => {
    const classIvars = rubyIncludes(
      {
        "mail.rb": `
          module Mail
            @@delivery_interceptors = []
            @locators = {}
          end
        `,
      },
      "classIvars",
    );
    expect(classIvars["Mail"]).toEqual(["delivery_interceptors", "locators"]);
    const moduleIvars = rubyIncludes(
      { "mail.rb": "module Mail\n  @@delivery_interceptors = []\nend\n" },
      "moduleIvars",
    );
    expect(moduleIvars["Mail"]).toEqual(["delivery_interceptors"]);
  });

  it("records an include inside class << self as an extend", () => {
    const fixtures = {
      "stringify_keys.rb": `
        module StringifyKeys
          module ClassMethods
            def recurse(object); end
          end
          module Other; end
          class << self
            include ClassMethods
            include(Other)
          end
        end
      `,
    };
    expect(rubyIncludes(fixtures, "includes")["StringifyKeys"]).toEqual([]);
    expect(rubyIncludes(fixtures, "extends")["StringifyKeys"]).toEqual(["ClassMethods", "Other"]);
  });

  it("does not file a def on a constant's object as a class method", () => {
    const fixtures = {
      "execution_wrapper.rb": `
        class ExecutionWrapper
          Null = Object.new
          def Null.complete!; end
          def self.wrap; end
          def ExecutionWrapper.active?; end
        end
      `,
    };
    const names = (
      rubyIncludes(fixtures, "classMethods")["ExecutionWrapper"] as unknown as {
        name: string;
      }[]
    ).map((m) => m.name);
    expect(names).toEqual(["wrap", "active?"]);
  });

  it("files a module_function def as one module method, as module_function :name does", () => {
    const fixtures = {
      "action_cable.rb": `
        module ActionCable
          module_function def server
            @server ||= 1
          end
          def ping; end
          module_function :ping
        end
      `,
    };
    const names = (edge: string) =>
      (rubyIncludes(fixtures, edge)["ActionCable"] as unknown as { name: string }[]).map(
        (m) => m.name,
      );
    expect(names("classMethods")).toEqual(["server", "ping"]);
    expect(names("instanceMethods")).toEqual([]);
  });

  it("does not attribute an on_load block's include to the enclosing class", () => {
    // railtie.rb:271-273 — the module is included into ActiveJob::Base when
    // active_job loads, NOT into ActiveRecord::Railtie. Attributing it to the
    // enclosing class credits JobRuntime#instrument to a class Rails never
    // puts it on, which is an expectation no faithful port can satisfy.
    const includes = rubyIncludes({
      "railtie.rb": `
        module ActiveRecord
          class Railtie < Rails::Railtie
            initializer "active_record.log_runtime" do
              ActiveSupport.on_load(:active_job) do
                include ActiveRecord::Railties::JobRuntime
              end
            end
          end
        end
      `,
    });
    expect(includes["ActiveRecord::Railtie"]).toEqual([]);
  });

  it("records an on_load block's include against the hook and the classes that run it", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hooks-rb-"));
    try {
      fs.writeFileSync(
        path.join(dir, "railtie.rb"),
        `
        module ActiveRecord
          class Railtie
            initializer "active_record.log_runtime" do
              ActiveSupport.on_load(:action_controller) do
                include ActiveRecord::Railties::ControllerRuntime
              end
            end
          end
        end
      `,
      );
      fs.writeFileSync(
        path.join(dir, "base.rb"),
        `
        module ActionController
          class Base
            ActiveSupport.run_load_hooks(:action_controller, self)
          end
        end
      `,
      );
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        %w[railtie.rb base.rb].each { |rel| ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)}) }
        puts JSON.generate(mixins: ex.hook_mixins, targets: ex.load_hook_targets)
      `;
      expect(JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }))).toEqual({
        mixins: [
          {
            hook: "action_controller",
            statement: { kind: "include", names: ["ActiveRecord::Railties::ControllerRuntime"] },
          },
        ],
        targets: { action_controller: ["ActionController::Base"] },
      });
      const dropped = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        %w[railtie.rb base.rb].each { |rel| ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)}) }
        ex.drop_files!([File.join(${JSON.stringify(dir)}, "railtie.rb")], ${JSON.stringify(dir)})
        puts JSON.generate(classes: ex.classes.keys, modules: ex.modules.keys, mixins: ex.hook_mixins.length)
      `;
      expect(JSON.parse(execFileSync("ruby", ["-e", dropped], { encoding: "utf-8" }))).toEqual({
        classes: ["ActionController::Base"],
        modules: ["ActionController"],
        mixins: 1,
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reads a paren-less run_load_hooks and a constant target resolved from its namespace", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hooks-rb-"));
    try {
      fs.writeFileSync(
        path.join(dir, "request.rb"),
        `
        module ActionDispatch
          class Request
          end
          class Response
          end
          ActiveSupport.run_load_hooks(:action_dispatch_response, Response)
          ActiveSupport.run_load_hooks(:unknown_constant, Missing)
          ActiveSupport.run_load_hooks(:no_target)
          ActiveSupport.run_load_hooks(:config, Request.config)
          ActiveSupport.run_load_hooks(:instance, Request.new)
        end
        ActiveSupport.run_load_hooks :action_dispatch_request, ActionDispatch::Request
        ActiveSupport.run_load_hooks :unknown, ActionDispatch::Missing
      `,
      );
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "request.rb"), ${JSON.stringify(dir)})
        puts JSON.generate(ex.load_hook_targets)
      `;
      expect(JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }))).toEqual({
        action_dispatch_response: ["ActionDispatch::Response"],
        action_dispatch_request: ["ActionDispatch::Request"],
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("still attributes a class-body include to the enclosing class", () => {
    const includes = rubyIncludes({
      "base.rb": `
        module ActiveRecord
          class Base
            include ActiveRecord::Core
          end
        end
      `,
    });
    expect(includes["ActiveRecord::Base"]).toEqual(["ActiveRecord::Core"]);
  });

  it("records a prepend edge on a class and on a module, absolute names kept as include keeps them", () => {
    const fixtures = {
      "connection_pool.rb": `
        module ActiveRecord
          module ConnectionAdapters
            module QueryCache
              prepend(Dirties)
            end
            class ConnectionPool
              prepend QueryCache::ConnectionPoolConfiguration
              prepend ::MonitorMixin
              include ::MonitorMixin
            end
          end
        end
      `,
    };
    const prepends = rubyIncludes(fixtures, "prepends");
    expect(prepends["ActiveRecord::ConnectionAdapters::ConnectionPool"]).toEqual([
      "QueryCache::ConnectionPoolConfiguration",
      "::MonitorMixin",
    ]);
    expect(rubyIncludes(fixtures)["ActiveRecord::ConnectionAdapters::ConnectionPool"]).toEqual([
      "::MonitorMixin",
    ]);
    expect(prepends["ActiveRecord::ConnectionAdapters::QueryCache"]).toEqual(["Dirties"]);
  });

  it("records include, prepend and extend statements in source order, arguments as written", () => {
    const order = rubyIncludes(
      {
        "base.rb": `
          module ActiveRecord
            class Base
              include ActiveModel::API
              extend ConnectionHandling
              include Core, Persistence
              prepend Suppressor
              extend Querying
            end
            class Relation
            end
          end
        `,
      },
      "mixinOrder",
    );
    expect(order["ActiveRecord::Base"]).toEqual([
      { kind: "include", names: ["ActiveModel::API"] },
      { kind: "extend", names: ["ConnectionHandling"] },
      { kind: "include", names: ["Core", "Persistence"] },
      { kind: "prepend", names: ["Suppressor"] },
      { kind: "extend", names: ["Querying"] },
    ]);
    expect(order["ActiveRecord::Relation"]).toBeNull();
  });

  it("unrolls an include loop over a constant list of modules", () => {
    const includes = rubyIncludes({
      "api.rb": `
        module ActionController
          class API
            MODULES = [
              AbstractController::Rendering,
              UrlFor,
              ParamsWrapper
            ]

            MODULES.each do |mod|
              include mod
            end
          end
        end
      `,
    });
    expect(includes["ActionController::API"]).toEqual([
      "AbstractController::Rendering",
      "UrlFor",
      "ParamsWrapper",
    ]);
  });

  it("unrolls a brace-block include loop and leaves a loop with another body alone", () => {
    const includes = rubyIncludes({
      "api.rb": `
        module ActionController
          class API
            MODULES = [UrlFor, Redirecting]
            OTHERS = [Rescue]

            MODULES.each { |mod| include mod }
            OTHERS.each do |mod|
              puts mod
              include mod
            end
          end
        end
      `,
    });
    expect(includes["ActionController::API"]).toEqual(["UrlFor", "Redirecting"]);
  });

  function rubySkeletons(fixtures: Record<string, string>): Record<string, string[] | undefined> {
    return rubyField(fixtures, "skeleton");
  }

  it("drops an elsif arm only include_private distinguishes, and nothing else", () => {
    const fixtures = {
      "foo.rb": `
        class Foo
          def respond_to?(method, include_private_methods = false)
            if super
              true
            elsif !include_private_methods && super(method, true)
              false
            else
              !matched_attribute_method(method.to_s).nil?
            end
          end

          def other?(method, include_private = false)
            if super
              true
            elsif ready?(method)
              false
            end
          end

          def probe(method)
            super(method, true)
          end

          def bare?(method, include_all = false)
            if super
              true
            elsif !include_all and respond_to? method, true
              false
            end
          end
        end
      `,
    };
    const s = rubySkeletons(fixtures);
    expect(s["Foo#respond_to?"]).toEqual([
      "if",
      "ref:super",
      "ref:matched_attribute_method",
      "ref:to_s",
      "ref:nil?",
    ]);
    expect(s["Foo#other?"]).toEqual(["if", "ref:super", "if", "ref:ready?"]);
    const marks = rubyField(fixtures, "visibilityArms");
    expect(marks["Foo#respond_to?"]).toBe(true);
    expect(marks["Foo#bare?"]).toBe(true);
    expect(marks["Foo#other?"]).toBeNull();
    expect(rubyField(fixtures, "callArgs")["Foo#probe"]).toEqual([
      expect.objectContaining({ name: "super", args: ["id:method", "bool:true"] }),
    ]);
  });

  it("records the receiver kind of a receiver-restricted nested call", () => {
    const args = rubyField(
      {
        "foo.rb": `
        class Foo
          def m(x, **opts)
            foo(opts.merge!(a), x.class.dup, [1].flatten, x.find_all, merge!(b))
            x.dup.bar
            baz(&x.dup)
          end
        end
      `,
      },
      "callArgs",
    ) as unknown as Record<
      string,
      { name: string; args: string[]; recv?: string; flags: string[] }[]
    >;
    expect(args["Foo#m"]?.[0].args).toEqual([
      "call:merge!~hash",
      "call:dup~class",
      "call:flatten~array",
      "call:find_all~local",
      "call:merge!~self",
    ]);
    expect(args["Foo#m"]?.find((callSite) => callSite.name === "bar")).toMatchObject({
      recv: "call:dup",
    });
    expect(args["Foo#m"]?.find((callSite) => callSite.name === "baz")?.flags).toContain(
      "blockarg=call:dup",
    );
  });

  it("marks a send to a dynamically named setter", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def update_attribute(name, value)
            public_send("#{name}=", value)
          end

          def assign(record, name)
            record.send "#{name}=", 1
          end

          def dispatch(name)
            __send__(:"#{name}=", 2)
          end

          def read(name)
            public_send(name)
          end
        end
      `,
    });
    expect(s["Foo#update_attribute"]).toContain("send:setter");
    expect(s["Foo#assign"]).toContain("send:setter");
    expect(s["Foo#dispatch"]).toContain("send:setter");
    expect(s["Foo#read"]).not.toContain("send:setter");
  });

  it("emits one arm for a when carrying several values", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def type_with_size_to_sql(type, size)
            case size&.to_s
            when nil, "tiny", "medium", "long"
              sized(size)
            else
              raise ArgumentError, "bad"
            end
          end
        end
      `,
    });
    expect(
      s["Foo#type_with_size_to_sql"]!.filter((t) => t === "if" || t.startsWith("throw")),
    ).toEqual(["if", "throw:ArgumentError"]);
  });

  it("marks a when listing several values with its arity, and a lone value not at all", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def build_quoted(other, attribute = nil)
            case other
            when Arel::Nodes::Node, Arel::Table, Arel::Nodes::SqlLiteral
              other
            when Arel::Attributes::Attribute
              attribute
            end
          end
        end
      `,
    });
    expect(s["Foo#build_quoted"]).toEqual(["if", "when:3", "if"]);
  });

  it("marks `String === x || Symbol === x` on one operand as one String test", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def order(x)
            String === x || Symbol === x ? lit(x) : x
          end

          def partition(x)
            ::String === x || ::Symbol === x ? lit(x) : x
          end

          def mixed(x, y)
            String === x || Symbol === y
          end
        end
      `,
    });
    expect(s["Foo#order"]).toEqual(["if", "or:string-symbol", "ref:lit"]);
    expect(s["Foo#partition"]).toEqual(["if", "or:string-symbol", "ref:lit"]);
    expect(s["Foo#mixed"]).toEqual(["or"]);
  });

  it("counts a safe-navigation assignment as the conditional write it is", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def discard
            @raw&.automatic_close = false
            @raw&.close
            @other.automatic_close = false
          end
        end
      `,
    });
    expect(s["Foo#discard"]!.filter((t) => t === "if")).toEqual(["if"]);
  });

  it("reads the arms of a String handed to class_eval / module_eval", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def self.add_jobs(mixin)
            mixin.class_eval <<-CODE, __FILE__, __LINE__ + 1
              def _after_commit_jobs
                raise Boom unless ready
                @_after_commit_jobs ||= []
              end
            CODE
          end

          def self.paren
            module_eval("def a; b && c; end")
          end

          def self.interpolated(name)
            class_eval <<-CODE
              def #{"#"}{name}
                @x ||= []
              end
            CODE
          end
        end
      `,
    });
    expect(s["Foo#add_jobs"]).toEqual(["ref:class_eval", "if", "throw:Boom", "or"]);
    expect(s["Foo#paren"]).toEqual(["ref:module_eval", "and"]);
    expect(s["Foo#interpolated"]).toEqual(["ref:class_eval"]);
  });

  it("unrolls a prefixed class_eval template and a splat-param class_eval macro", () => {
    const notes = rubyField(
      {
        "config.rb": `
          class Config < Hash
            def self.hash_accessor(*names)
              names.each do |name|
                class_eval <<-METHOD, __FILE__, __LINE__ + 1
                  def #{name}
                    self[:#{name}]
                  end

                  def #{name}=(value)
                    self[:#{name}] = value
                  end
                METHOD
              end
            end

            hash_accessor :failure_app, :default_scope

            %w(after_fetch on_request).each do |filter|
              class_eval <<-METHOD, __FILE__, __LINE__ + 1
                def prepend_#{filter}(options={}, &block)
                  #{filter}(options, :unshift, &block)
                end
              METHOD
            end
          end
        `,
      },
      "notes",
    );
    expect(notes["Config#failure_app"]).toBe("class_eval_macro");
    expect(notes["Config#failure_app="]).toBe("class_eval_macro");
    expect(notes["Config#default_scope="]).toBe("class_eval_macro");
    expect(notes["Config#prepend_after_fetch"]).toBe("class_eval");
    expect(notes["Config#prepend_on_request"]).toBe("class_eval");
  });

  it("expands a forwarded single-member class_eval macro called through with_options", () => {
    const notes = rubyField(
      {
        "mapping.rb": `
          module Devise
            class Mapping
              def self.add_module(m)
                class_eval <<-METHOD, __FILE__, __LINE__ + 1
                  def #{m}?
                    self.modules.include?(:#{m})
                  end
                METHOD
              end
            end
          end
        `,
        "modules.rb": `
          Devise.with_options model: true do |d|
            d.with_options strategy: true do |s|
              s.add_module :database_authenticatable, controller: :sessions
            end
            d.add_module :confirmable
          end
          Devise.add_module :lockable
        `,
        "zz_devise.rb": `
          module Devise
            def self.add_module(module_name, options = {})
              ALL.insert (options[:insert_at] || -1), module_name
              Devise::Mapping.add_module module_name
            end
          end
        `,
      },
      "notes",
    );
    expect(notes["Devise::Mapping#database_authenticatable?"]).toBe("class_eval_macro");
    expect(notes["Devise::Mapping#confirmable?"]).toBe("class_eval_macro");
    expect(notes["Devise::Mapping#lockable?"]).toBe("class_eval_macro");
  });

  it("emits an ordered control + call skeleton, with duplicates, alongside calls", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def create(xs)
            raise Boom if dirty
            xs.each { |x| save(x) }
            begin
              save(xs[0])
            rescue StandardError
              rollback
            end
          end

          def build
            cached || Thing.new
          end
        end
      `,
    });
    expect(s["Foo#create"]).toEqual([
      "if",
      "ref:dirty",
      "throw:Boom",
      "ref:each",
      "ref:save",
      "try",
      "ref:save",
      "ref:get",
      "rescue",
      "ref:rollback",
    ]);
    expect(s["Foo#build"]).toEqual(["ref:cached", "or", "new:Thing"]);
  });

  it("tokens an `||` whose right side exits as an arm", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def merge
            reflection = lookup || return
            preload(reflection)
          end

          def each_option
            items.each { |item| option = pick(item) || next }
          end

          def fallback
            lookup || default
          end
        end
      `,
    });
    expect(s["Foo#merge"]).toEqual(["ref:lookup", "if", "ref:preload"]);
    expect(s["Foo#each_option"]).toEqual(["ref:items", "ref:each", "ref:pick", "if"]);
    expect(s["Foo#fallback"]).toEqual(["ref:lookup", "or", "ref:default"]);
  });

  it("carries the raised class on the throw token, however the raise is spelled", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def a; raise Boom, "m"; end
          def b; raise Boom.new("m"); end
          def c; raise Boom; end
          def d; raise(ActiveRecord::RecordNotSaved, "m"); end
        end
      `,
    });
    expect(s["Foo#a"]).toEqual(["throw:Boom", 'msg:Boom:["m"]']);
    expect(s["Foo#b"]).toEqual(["throw:Boom", 'msg:Boom:["m"]', "new:Boom"]);
    expect(s["Foo#c"]).toEqual(["throw:Boom"]);
    expect(s["Foo#d"]).toEqual(["throw:RecordNotSaved", 'msg:RecordNotSaved:["m"]']);
  });

  it("carries the text between a raised message's interpolations", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def a; raise "no #{x} in" \\
            " #{y}."; end
          def b; raise Boom, "it's " + x; end
          def c; raise Boom, <<~MSG.squish; end
            two
            lines
          MSG
          def d; raise Boom, text; end
          def e; raise klass, "m"; end
          def f; raise "a  b".squish; end
          def g; raise Boom, "#{x} is"; end
        end
      `,
    });
    const messages = (name: string) => s[`Foo#${name}`]!.filter((t) => t.startsWith("msg:"));
    expect(messages("a")).toEqual(['msg:RuntimeError:["no","in","."]']);
    expect(messages("b")).toEqual(['msg:Boom:["it\'s",""]']);
    expect(messages("c")).toEqual(['msg:Boom:["two lines"]']);
    expect(messages("d")).toEqual([]);
    expect(messages("e")).toEqual([]);
    expect(messages("f")).toEqual(['msg:RuntimeError:["a b"]']);
    expect(messages("g")).toEqual(['msg:Boom:["","is"]']);
  });

  it("leaves a classless raise as the bare throw token", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def a; raise; end
          def b; raise "m"; end
          def c(e); raise e; end
        end
      `,
    });
    expect(s["Foo#a"]).toEqual(["throw"]);
    expect(s["Foo#b"]).toEqual(["throw", 'msg:RuntimeError:["m"]']);
    expect(s["Foo#c"]).toEqual(["throw"]);
  });

  it("reads raise on a thread or fiber as a member call, and on Kernel or self as the throw", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def a(thr); thr.raise(Boom.new, "m"); end
          def b; @fiber.raise(Boom, "m"); end
          def c; Kernel.raise Boom; end
          def d; ::Kernel.raise Boom; end
          def e; self.raise Boom; end
        end
      `,
    });
    expect(s["Foo#a"]).toContain("ref:raise");
    expect(s["Foo#a"]!.some((t) => t.startsWith("throw"))).toBe(false);
    expect(s["Foo#b"]).toContain("ref:raise");
    expect(s["Foo#c"]).toEqual(["throw"]);
    expect(s["Foo#d"]).toEqual(["throw"]);
    expect(s["Foo#e"]).toEqual(["throw"]);
  });

  it("tokens Kernel#fail as the throw raise is, class and all", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def a(cmd); fail run_cmd_error(cmd) unless system(cmd); end
          def b; fail NotImplementedError; end
        end
      `,
    });
    expect(s["Foo#a"]).toEqual(["if", "ref:system", "throw", "ref:run_cmd_error"]);
    expect(s["Foo#b"]).toEqual(["throw:NotImplementedError"]);
  });

  it("reads fail as a call in a file that defines a fail of its own", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def get(env); return fail(405, "Method Not Allowed") unless ok?(env); end
          def fail(status, body); [status, {}, [body]]; end
        end
      `,
    });
    expect(s["Foo#get"]).toEqual(["if", "ref:ok?", "ref:fail"]);
  });

  it("reads fail with a Symbol as a call, since Kernel#fail refuses one", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo < Base
          def a; fail(:invalid); end
          def b; fail :not_found; end
          def c; fail(quiet ? :invalid : :not_found); end
          def d; fail(quiet ? :invalid : "message"); end
        end
      `,
    });
    expect(s["Foo#a"]).toEqual(["ref:fail"]);
    expect(s["Foo#b"]).toEqual(["ref:fail"]);
    expect(s["Foo#c"]).toContain("ref:fail");
    expect(s["Foo#c"]!.join()).not.toContain("throw");
    expect(s["Foo#d"]!.join()).toContain("throw");
  });

  it("emits a short-circuit token for a logical op-assign, as the ??= port does", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def a; @x ||= compute; end
          def b; @y &&= compute; end
          def c; @z += 1; end
        end
      `,
    });
    expect(s["Foo#a"]).toEqual(["or", "ref:compute"]);
    expect(s["Foo#b"]).toEqual(["and", "ref:compute"]);
    expect(s["Foo#c"] ?? []).toEqual([]);
  });

  it("emits or/and per operator family, never if, for a short-circuit", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def a; cached || build; end
          def b; cached and build; end
          def c; cached && build; end
          def d; cached or build; end
        end
      `,
    });
    expect(s["Foo#a"]).toEqual(["ref:cached", "or", "ref:build"]);
    expect(s["Foo#b"]).toEqual(["ref:cached", "and", "ref:build"]);
    expect(s["Foo#c"]).toEqual(["ref:cached", "and", "ref:build"]);
    expect(s["Foo#d"]).toEqual(["ref:cached", "or", "ref:build"]);
  });

  it("emits try for a modifier rescue, which Ripper hangs off :rescue_mod", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def initialize(xs)
            @v = load(xs) rescue nil
          end
        end
      `,
    });
    expect(s["Foo#initialize"]).toEqual(["try", "ref:load", "rescue"]);
  });

  it("marks a class_eval def with parameters whose template does not parse", () => {
    const fixtures = {
      "shelf.rb": `
        class Shelf
          %i(push pop).each do |method|
            class_eval(<<~RUBY, __FILE__, __LINE__ + 1)
              def #{method}(*args)
                @books.#{method}(*args)
              end
              ruby2_keywords :#{method} if respond_to?(:ruby2_keywords, true)
            RUBY
          end
          %i(size count).each do |method|
            class_eval(<<~RUBY, __FILE__, __LINE__ + 1)
              def #{method}
                @books.#{method}
              end
              public :#{method} if true
            RUBY
          end
        end
      `,
    };
    const unknown = rubyField(fixtures, "signatureUnknown");
    const marked = Object.keys(unknown).filter((name) => unknown[name]);
    expect(marked.sort()).toEqual(["Shelf#pop", "Shelf#push"]);
  });

  it("marks a define_method given a method object, whose signature it cannot read", () => {
    const fixtures = {
      "shelf.rb": `
        class Shelf
          define_method(:locate, Kernel.instance_method(:respond_to?))
          define_method(:count) { 1 }
        end
      `,
    };
    const unknown = rubyField(fixtures, "signatureUnknown");
    expect(unknown["Shelf#locate"]).toBe(true);
    expect(unknown["Shelf#count"]).toBeNull();
  });

  it("records the ivars a module's initialize assigns, and no class's", () => {
    const fixtures = {
      "steps.rb": `
        module Steps
          def initialize
            super
            @step = 0
            @done ||= false
          end
        end
        class Task
          include Steps
          def initialize; @name = 1; end
        end
      `,
    };
    const assigned = rubyField(fixtures, "assignedIvars", "modules");
    expect(assigned["Steps#initialize"]).toEqual(["done", "step"]);
    expect(rubyField(fixtures, "assignedIvars")["Task#initialize"]).toBeNull();
  });

  // A `define_method(name) { … }` body IS the method body and is right there in
  // the AST, so it goes through the same collectors the literal-`def` path uses
  // — without this every generated method reads as a zero-call one to
  // `parity:api:calls`, which is indistinguishable from a body that genuinely
  // calls nothing (RFC 0126).
  it("records the calls of a define_method block body", () => {
    const fixtures = {
      "foo.rb": `
        class Foo
          define_method(:language) { self[:language].send(:to_s) unless self[:language].nil? }

          def literal
            self[:language].send(:to_s) unless self[:language].nil?
          end
        end
      `,
    };
    const calls = rubyCalls(fixtures);
    expect(calls["Foo#language"]).toEqual(["nil?", "send"]);
    expect(calls["Foo#language"]).toEqual(calls["Foo#literal"]);
    expect(rubySkeletons(fixtures)["Foo#language"]).toEqual(rubySkeletons(fixtures)["Foo#literal"]);
  });

  // record_body_facts is the WHOLE body-fact pipeline, not just calls: the
  // literal-`def` paths go through it too, so the generated and `def`-written
  // halves cannot drift back apart.
  it("records the option keys and deps of a define_method block body", () => {
    const fixtures = {
      "foo.rb": `
        class Foo
          define_method(:generated) do |options = {}|
            ActiveSupport::Notifications.instrument(options[:name], options.fetch(:scope))
          end

          def literal(options = {})
            ActiveSupport::Notifications.instrument(options[:name], options.fetch(:scope))
          end
        end
      `,
    };
    for (const field of ["option_keys", "deps", "depRefs", "skeleton", "callArgs"]) {
      const out = rubyField(fixtures, field);
      expect({ field, value: out["Foo#generated"] }).toEqual({
        field,
        value: out["Foo#literal"],
      });
    }
    expect(rubyField(fixtures, "option_keys")["Foo#generated"]).toEqual(["name", "scope"]);
  });

  // rfc4646.rb:34 — `RFC4646_FORMATS.each do |name, format| define_method(name)
  // { self[name].send(format) … } end` generates four accessors whose dispatch
  // is format-dependent. Each unrolled member records the same block body.
  it("records the calls of a loop-unrolled define_method block body", () => {
    const calls = rubyCalls({
      "foo.rb": `
        class Foo
          FORMATS = { language: :downcase, script: :capitalize }

          FORMATS.each do |name, format|
            define_method(name) { self[name].send(format) unless self[name].nil? }
          end
        end
      `,
    });
    expect(calls["Foo#language"]).toEqual(["nil?", "send"]);
    expect(calls["Foo#script"]).toEqual(["nil?", "send"]);
  });

  it("resolves a bare constant through the reading scope and its enclosing namespaces", () => {
    const calls = rubyCalls({
      "a.rb": `
        module Http
          class Csp
            DIRECTIVES = { base_uri: "base-uri" }
          end
          class Other
            FORMATS = { script: :capitalize }
          end
        end
      `,
      "b.rb": `
        module Http
          class Policy
            DIRECTIVES = { camera: "camera" }
            DIRECTIVES.each { |name, d| define_method(name) { d.to_s } }
          end

          FORMATS = { language: :downcase }
          class Csp
            class Inner
              FORMATS.each { |name, f| define_method(name) { f.to_s } }
            end
          end
        end
      `,
    });
    expect(Object.keys(calls).filter((k) => k.startsWith("Http::Policy#"))).toEqual([
      "Http::Policy#camera",
    ]);
    expect(Object.keys(calls).filter((k) => k.startsWith("Http::Csp::Inner#"))).toEqual([
      "Http::Csp::Inner#language",
    ]);
  });

  it("reads a named capture bound by `=~` as a local, not a call", () => {
    const fixtures = {
      "foo.rb": `
        class Foo
          def prepare_column_options(column)
            spec = super
            if /\\A(?<size>tiny|medium|long)(?:text|blob)/ =~ column.sql_type
              spec = { size: size.to_sym.inspect }.merge!(spec)
            end
            spec
          end
        end
      `,
    };
    expect(rubyCalls(fixtures)["Foo#prepare_column_options"]).toEqual([
      "super",
      "sql_type",
      "to_sym",
      "inspect",
      "merge!",
    ]);
    expect(rubySkeletons(fixtures)["Foo#prepare_column_options"]).toEqual([
      "ref:super",
      "if",
      "ref:sql_type",
      "ref:to_sym",
      "ref:inspect",
      "ref:merge!",
    ]);
  });

  it("emits one if per when clause of a case, and none for the case itself", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def lock(kind)
            case kind
            when :a then a
            when :b then b
            when :c then c
            else z
            end
          end
        end
      `,
    });
    expect(s["Foo#lock"]).toEqual(["if", "ref:a", "if", "ref:b", "if", "ref:c", "ref:z"]);
  });

  it("emits one rescue per rescue clause, after the bodystmt's try", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def translate_exception(e)
            run
          rescue Busy
            busy
          rescue Locked
            locked
          end
        end
      `,
    });
    expect(s["Foo#translate_exception"]).toEqual([
      "try",
      "ref:run",
      "rescue",
      "ref:busy",
      "rescue",
      "ref:locked",
    ]);
  });

  it("only binds the capture for the rest of the method, not the lines before it", () => {
    // The skeleton keeps duplicates, so it distinguishes the pre-binding read
    // (still a call) from the post-binding one (a local) where the uniq'd
    // call-set cannot.
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def check(str)
            size
            /(?<size>tiny)/ =~ str
            size
          end
        end
      `,
    });
    expect(s["Foo#check"]).toEqual(["ref:size"]);
  });

  it("records Kernel#fail as raise in a file with no fail of its own", () => {
    const c = rubyCalls({
      "foo.rb": `
        class Foo
          def a; fail "missing" unless ok?; end
        end
      `,
      "bar.rb": `
        class Bar
          def get; fail(405, "no"); end
          def fail(status, body); [status, body]; end
        end
      `,
    });
    expect(c["Foo#a"]).toEqual(["ok?", "raise"]);
    expect(c["Bar#get"]).toEqual(["fail"]);
  });

  it("leaves a literal-new out of the call sequence", () => {
    const c = rubyCalls({
      "foo.rb": `
        class Foo
          def a
            h = Hash.new
            h[:x] = build
            Cookie.new(h)
          end
        end
      `,
    });
    expect(c["Foo#a"]).toEqual(["build", "new"]);
  });

  it("still reads a bare name as a call when the regexp is on the right of `=~`", () => {
    const c = rubyCalls({
      "foo.rb": `
        class Foo
          def check(s)
            s =~ /(?<size>tiny)/
            size
          end
        end
      `,
    });
    expect(c["Foo#check"]).toEqual(["size"]);
  });

  it("emits a chained call's refs in evaluation order, receiver first", () => {
    const s = rubySkeletons({
      "foo.rb": `
        class Foo
          def through_scope
            scope = through_reflection.klass.unscoped
            Preloader.new(scope: scope).loaders
          end
        end
      `,
    });
    expect(
      rubyCalls({
        "foo.rb": `
        class Foo
          def through_scope
            scope = through_reflection.klass.unscoped
            Preloader.new(scope: scope).loaders
          end
        end
      `,
      })["Foo#through_scope"],
    ).toEqual(["through_reflection", "klass", "unscoped", "new", "loaders"]);
    expect(s["Foo#through_scope"]).toEqual([
      "ref:through_reflection",
      "ref:klass",
      "ref:unscoped",
      "new:Preloader",
      "ref:loaders",
    ]);
  });

  it("emits a nested argument before the call it is passed to", () => {
    // Ruby EVALUATION order (collection_association.rb:121): the argument runs
    // first, so the port's `await`-forced hoist into a local records the same
    // sequence as the nested spelling. extract-ts-api.ts#collectCalls agrees.
    const c = rubyCalls({
      "foo.rb": `
        class Foo
          def build(attributes)
            add_to_target(build_record(attributes), replace: true)
          end

          def block_body(xs)
            xs.each { |x| save(x) }
          end

          def lambda_arg
            scope :active, -> { where(status: 0) }
          end
        end
      `,
    });
    expect(c["Foo#build"]).toEqual(["build_record", "add_to_target"]);
    // A block, and the lambda literal that is a block in all but name, still
    // follow the call they hang off — the port spells both as the callback
    // argument the TS side defers, or as a `for` body.
    expect(c["Foo#block_body"]).toEqual(["each", "save"]);
    expect(c["Foo#lambda_arg"]).toEqual(["scope", "where"]);
  });

  it("records the line an initialize / new def closes on, and no other def's", () => {
    const ends = rubyField(
      {
        "foo.rb": `class Foo
  def initialize(attributes = nil,
                 options = {}) # reaches the end
    sql = <<~SQL
      select 1
    end
    SQL
    def helper; end
    assign_attributes(attributes) if attributes
    super()
  end # trailing

  def save
    true
  end
end
class Bar
  def initialize; end
end
class Baz
  def initialize(x) = @x =
    x
end
`,
      },
      "endLine",
    );
    expect(ends).toMatchObject({
      "Foo#initialize": 11,
      "Bar#initialize": 18,
      "Baz#initialize": 22,
    });
    expect(ends["Foo#save"]).toBeNull();
  });

  it('records super(args) and bare super as a "super" call', () => {
    const c = rubyCalls({
      "foo.rb": `
        class Foo
          def save
            super
            run_callbacks(:save)
          end

          def reload
            super(force: true)
          end
        end
      `,
    });
    expect(c["Foo#save"]).toContain("super");
    expect(c["Foo#save"]).toContain("run_callbacks");
    expect(c["Foo#reload"]).toContain("super");
  });

  it("does not synthesize a super call when the body never chains", () => {
    const c = rubyCalls({
      "bar.rb": `
        class Bar
          def touch
            run_callbacks(:touch)
          end
        end
      `,
    });
    expect(c["Bar#touch"]).not.toContain("super");
    expect(c["Bar#touch"]).toContain("run_callbacks");
  });
});

describe(
  "Ruby extractor inert-receiver call suppression",
  { timeout: RUBY_SUBPROCESS_TIMEOUT_MS },
  () => {
    const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

    // Returns a map of "<fqn>#<method>" -> { calls, weakCalls }.
    function rubyWeakCalls(
      fixtures: Record<string, string>,
    ): Record<string, { calls?: string[]; weakCalls?: string[] }> {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "weak-rb-"));
      try {
        for (const [rel, src] of Object.entries(fixtures)) {
          const p = path.join(dir, rel);
          fs.mkdirSync(path.dirname(p), { recursive: true });
          fs.writeFileSync(p, src);
        }
        const rels = JSON.stringify(Object.keys(fixtures));
        const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        JSON.parse(${JSON.stringify(rels)}).each do |rel|
          ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)})
        end
        out = {}
        ex.classes.each do |fqn, info|
          (info[:instanceMethods] + info[:classMethods]).each do |m|
            out["#{fqn}##{m[:name]}"] = { calls: m[:calls], weakCalls: m[:weakCalls] }
          end
        end
        puts JSON.generate(out)
      `;
        const stdout = execFileSync("ruby", ["-e", driver], { encoding: "utf-8" });
        return JSON.parse(stdout);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    it("marks local-variable and literal receivers weak", () => {
      const c = rubyWeakCalls({
        "foo.rb": `
        class Foo
          def a(opts)
            xs = [1]
            xs.first
            opts.fetch(:k)
            {}.merge(other)
            "s".upcase
            :sym.to_proc
            1.to_s
          end
        end
      `,
      });
      expect(c["Foo#a"].weakCalls?.sort()).toEqual(
        ["fetch", "first", "merge", "to_proc", "to_s", "upcase"].sort(),
      );
    });

    it("suppresses a paren-less qualified call on a local variable", () => {
      // `opts.assert_valid_keys :a` parses as :command_call, not :call — the
      // receiver check has to cover both or half the noise survives.
      const c = rubyWeakCalls({
        "cmd.rb": `
        class Cmd
          def d(opts)
            opts.assert_valid_keys :a
          end

          def e
            @config.assert_valid_keys :b
          end
        end
      `,
      });
      expect(c["Cmd#d"].weakCalls).toEqual(["assert_valid_keys"]);
      expect(c["Cmd#e"].calls).toContain("assert_valid_keys");
      expect(c["Cmd#e"].weakCalls ?? []).toEqual([]);
    });

    it("still records self, ivar, constant and method-chain receivers", () => {
      const c = rubyWeakCalls({
        "bar.rb": `
        class Bar
          def b
            self.save
            @association.reader
            Baz.build
            owner.target.destroy
          end
        end
      `,
      });
      expect(c["Bar#b"].calls).toEqual(
        expect.arrayContaining(["save", "reader", "build", "destroy"]),
      );
      expect(c["Bar#b"].weakCalls ?? []).toEqual([]);
    });

    it("keeps a name significant when any occurrence has a live receiver", () => {
      const c = rubyWeakCalls({
        "baz.rb": `
        class Baz
          def c(list)
            list.save
            owner.save
          end
        end
      `,
      });
      expect(c["Baz#c"].calls).toContain("save");
      expect(c["Baz#c"].weakCalls ?? []).not.toContain("save");
    });

    it("drops a Ruby core method call in a core_ext body but keeps a ported one", () => {
      const c = rubyWeakCalls({
        "lib/active_support/core_ext/array/access.rb": `
        class Array
          def sole
            case count
            when 1 then return first
            end
            in_groups_of(2)
          end
        end
      `,
      });
      // `count`/`first` are Ruby core on the reopened receiver; `in_groups_of` is
      // an ActiveSupport extension the port really does have to call.
      expect(c["Array#sole"].weakCalls?.sort()).toEqual(["count", "first"]);
      expect(c["Array#sole"].calls).toContain("in_groups_of");
    });

    it("keeps a Ruby core method name significant outside core_ext", () => {
      const c = rubyWeakCalls({
        "lib/active_record/relation.rb": `
        class Relation
          def sole
            count
            first
          end
        end
      `,
      });
      expect(c["Relation#sole"].weakCalls ?? []).toEqual([]);
    });

    it("drops a Ruby core call on an Array-literal constant receiver", () => {
      const c = rubyWeakCalls({
        "lib/active_support/inflector/transliterate.rb": `
        class Inflector
          ALLOWED = [Encoding::UTF_8, Encoding::US_ASCII].freeze

          def transliterate(string)
            raise ArgumentError unless ALLOWED.include?(string)
          end

          def rules(string)
            I18N_RULES.include?(string)
          end
        end
      `,
      });
      // `ALLOWED` is an Array literal, so its `include?` is Array#include?;
      // `I18N_RULES` is not a literal collection in this file, so its `include?`
      // is still a call to a ported collaborator.
      expect(c["Inflector#transliterate"].weakCalls).toEqual(["include?"]);
      expect(c["Inflector#rules"].weakCalls ?? []).toEqual([]);
    });

    it("drops a Module method called unqualified inside a module_eval block", () => {
      const c = rubyWeakCalls({
        "lib/active_support/deprecation/method_wrappers.rb": `
        class MethodWrappers
          def deprecate_methods(target_module, method_name)
            target_module.module_eval do
              redefine_method(method_name) { deprecation_warning(method_name) }
              define_method(method_name) { }
            end
            define_method(method_name)
          end
        end
      `,
      });
      // `self` inside the block is the module, so `define_method` /
      // `redefine_method` there are Ruby metaprogramming; the same names outside
      // the block, and the ported `deprecation_warning`, stay significant.
      expect(c["MethodWrappers#deprecate_methods"].weakCalls?.sort()).toEqual([
        "module_eval",
        "redefine_method",
      ]);
      expect(c["MethodWrappers#deprecate_methods"].calls).toContain("define_method");
      expect(c["MethodWrappers#deprecate_methods"].calls).toContain("deprecation_warning");
    });

    it("drops a call on a Ruby core class constant receiver", () => {
      const c = rubyWeakCalls({
        "lib/active_support/file_utils.rb": `
        class Writer
          def write(path)
            File.stat(path)
            Module.new
            Baz.stat(path)
          end
        end
      `,
      });
      expect(c["Writer#write"].weakCalls?.sort()).toEqual(["new"]);
      expect(c["Writer#write"].calls).toContain("stat");
    });

    it("drops new at a Proc receiver while keeping it at a constant receiver", () => {
      const c = rubyWeakCalls({
        "qux.rb": `
        class Qux
          def d
            callback = Proc.new { |x| x.run }
            Wrapper.new(callback)
          end
        end
      `,
      });
      // `Proc.new { ... }` ports to an arrow function, which names no callee, so
      // the site can never be satisfied; `Wrapper.new` is a real construction the
      // TS side records as `constructor`.
      expect(c["Qux#d"].calls).toContain("new");
      expect(c["Qux#d"].calls?.filter((n) => n === "new")).toEqual(["new"]);
      expect(c["Qux#d"].calls).toContain("run");
    });

    it("drops a with_index chained after a block-less iterator, keeping an offset one", () => {
      const c = rubyWeakCalls({
        "indexed.rb": `
        class Indexed
          def f
            columns.map.with_index { |c, i| c[i] }
          end

          def g
            columns.map.with_index(1) { |c, i| c[i] }
          end
        end
      `,
      });
      expect(c["Indexed#f"].calls).toEqual(["columns", "map"]);
      expect(c["Indexed#g"].calls).toEqual(["columns", "map", "with_index"]);
    });

    it("drops the new a raise builds its error with, keeping any other new", () => {
      const c = rubyWeakCalls({
        "raiser.rb": `
        class Raiser
          def f
            raise ArgumentError.new("bad") unless ok?
            Wrapper.new(build)
          end
        end
      `,
      });
      // `raise Foo.new(msg)` and `raise Foo, msg` are one raise written two ways,
      // and the port spells both `throw new Foo(msg)` — so the raise's own `new`
      // carries no position (extract-ts-api.ts#isThrownConstruction drops the TS
      // half). `Wrapper.new` still does, and lands after `ok?`.
      expect(c["Raiser#f"].calls).toEqual(["ok?", "raise", "build", "new"]);
    });

    it("drops new and wrap at an ActiveRecord::Promise receiver, keeping any other new", () => {
      const c = rubyWeakCalls({
        "promised.rb": `
        class Promised
          def f
            return Promise::Complete.new(build) if done?
            Wrapper.new(result)
          end

          def g
            async ? Promise.wrap([]) : ActiveRecord::Promise.new(future, nil)
          end
        end
      `,
      });
      // The native JS promise is the port of ActiveRecord::Promise (packages/activerecord/CLAUDE.md
      // § "\`ActiveRecord::Promise\` is the native promise"), so the port writes
      // the value and names no callee. \`Wrapper.new\` still records.
      expect(c["Promised#f"].calls).toEqual(["done?", "build", "result", "new"]);
      expect(c["Promised#g"].calls ?? []).not.toContain("new");
      expect(c["Promised#g"].calls ?? []).not.toContain("wrap");
    });

    it("drops new entirely when Proc is the only receiver", () => {
      const c = rubyWeakCalls({
        "quux.rb": `
        class Quux
          def e
            Proc.new { greet }
          end
        end
      `,
      });
      expect(c["Quux#e"].calls ?? []).not.toContain("new");
      expect(c["Quux#e"].calls).toContain("greet");
    });
  },
);

describe(
  "Ruby extractor call-argument Proc.new suppression",
  { timeout: RUBY_SUBPROCESS_TIMEOUT_MS },
  () => {
    const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

    // Returns a map of "<fqn>#<method>" -> the recorded call sites' names.
    function rubyCallSiteNames(fixtures: Record<string, string>): Record<string, string[]> {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "args-rb-"));
      try {
        for (const [rel, src] of Object.entries(fixtures)) {
          const p = path.join(dir, rel);
          fs.mkdirSync(path.dirname(p), { recursive: true });
          fs.writeFileSync(p, src);
        }
        const rels = JSON.stringify(Object.keys(fixtures));
        const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        JSON.parse(${JSON.stringify(rels)}).each do |rel|
          ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)})
        end
        out = {}
        ex.classes.each do |fqn, info|
          (info[:instanceMethods] + info[:classMethods]).each do |m|
            out["#{fqn}##{m[:name]}"] = (m[:callArgs] || []).map { |s| s[:name] }
          end
        end
        puts JSON.generate(out)
      `;
        const stdout = execFileSync("ruby", ["-e", driver], { encoding: "utf-8" });
        return JSON.parse(stdout);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    it("drops the Proc.new site while keeping a constant-receiver new site", () => {
      const c = rubyCallSiteNames({
        "qux.rb": `
        class Qux
          def d
            callback = Proc.new { |x| x.run }
            Wrapper.new(callback)
          end
        end
      `,
      });
      expect(c["Qux#d"].filter((n) => n === "new")).toEqual(["new"]);
      expect(c["Qux#d"]).toContain("run");
    });

    it("drops the Promise.new / Promise::Complete.new / Promise.wrap sites", () => {
      const c = rubyCallSiteNames({
        "promised.rb": `
        class Promised
          def f
            return Promise::Complete.new(build) if done?
            Wrapper.new(result)
          end

          def g
            async ? Promise.wrap([]) : ActiveRecord::Promise.new(future, nil)
          end
        end
      `,
      });
      expect(c["Promised#f"].filter((n) => n === "new")).toEqual(["new"]);
      expect(c["Promised#f"]).toContain("build");
      expect(c["Promised#g"]).not.toContain("new");
      expect(c["Promised#g"]).not.toContain("wrap");
    });

    it("drops the new site entirely when Proc is the only receiver", () => {
      const c = rubyCallSiteNames({
        "quux.rb": `
        class Quux
          def e
            Proc.new { greet }
          end
        end
      `,
      });
      expect(c["Quux#e"]).not.toContain("new");
      expect(c["Quux#e"]).toContain("greet");
    });

    it("drops the new site a raise builds its error with, keeping an unrelated new", () => {
      const c = rubyCallSiteNames({
        "raiser.rb": `
        class Raiser
          def f(file)
            list = Set.new(versions)
            raise IllegalError.new(name_of(file)) unless ok?
            raise(OtherError.new(file))
            raise Wrapper.new(Inner.new(file))
            raise Bare.new file
          end
        end
      `,
      });
      expect(c["Raiser#f"]).toEqual([
        "new",
        "versions",
        "ok?",
        "raise",
        "name_of",
        "raise",
        "raise",
        "new",
        "raise",
      ]);
    });
  },
);

describe("Ruby extractor alias arity resolution", { timeout: RUBY_SUBPROCESS_TIMEOUT_MS }, () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  // Returns a map of "<fqn>#<method>" -> param-name array after running
  // resolve_aliases!, plus the method's `notes`/`alias_target` keys.
  function aliasParams(fixtures: Record<string, string>): Record<
    string,
    {
      params: string[];
      notes?: string;
      aliasResolved?: boolean;
      hasAliasTarget: boolean;
      visibility: string;
      docVisibility?: string;
    }
  > {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alias-rb-"));
    try {
      for (const [rel, src] of Object.entries(fixtures)) {
        const p = path.join(dir, rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, src);
      }
      const rels = JSON.stringify(Object.keys(fixtures));
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        JSON.parse(${JSON.stringify(rels)}).each do |rel|
          ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)})
        end
        ex.resolve_aliases!
        out = {}
        (ex.classes.to_a + ex.modules.to_a).each do |fqn, info|
          (info[:instanceMethods] + info[:classMethods]).each do |m|
            out["#{fqn}##{m[:name]}"] = {
              params: m[:params].map { |p| p[:name] },
              notes: m[:notes],
              aliasResolved: m[:aliasResolved],
              hasAliasTarget: m.key?(:alias_target),
              visibility: m[:visibility],
              docVisibility: m[:docVisibility],
            }
          end
        end
        puts JSON.generate(out)
      `;
      const stdout = execFileSync("ruby", ["-e", driver], { encoding: "utf-8" });
      return JSON.parse(stdout);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("copies the target's params onto a bare `alias` (arel visitor pattern)", () => {
    const r = aliasParams({
      "v.rb": `
        module Arel
          module Visitors
            class ToSql
              def unsupported(o, collector); end
              def visit_Array(o, collector); end
              alias :visit_String :unsupported
              alias :visit_Set :visit_Array
            end
          end
        end
      `,
    });
    // The alias keeps its note but now reports the target's 2-arg arity, so a
    // faithful TS delegator `visitString(o, collector)` no longer false-flags.
    expect(r["Arel::Visitors::ToSql#visit_String"]).toMatchObject({
      params: ["o", "collector"],
      notes: "alias",
    });
    expect(r["Arel::Visitors::ToSql#visit_Set"].params).toEqual(["o", "collector"]);
    // The transient resolution key never reaches the manifest.
    expect(r["Arel::Visitors::ToSql#visit_String"].hasAliasTarget).toBe(false);
  });

  it("gives an alias its target's visibility, which a later `private` overrides", () => {
    const r = aliasParams({
      "r.rb": `
        class Range
          def overlap?(other); end
          def step; end
          private
          def hidden; end
          alias :overlaps? :overlap?
          alias :concealed :hidden
          alias :walk :step
          private :walk
        end
      `,
    });
    expect(r["Range#overlaps?"].visibility).toBe("public");
    expect(r["Range#concealed"].visibility).toBe("private");
    expect(r["Range#walk"].visibility).toBe("private");
  });

  it("leaves a `def self.` under `private` public, and one of `class << self` private", () => {
    const r = aliasParams({
      "s.rb": `
        class Disk
          private
          def self.resolve; end
          class << self
            private
            def open; end
          end
        end
      `,
    });
    expect(r["Disk#resolve"].visibility).toBe("public");
    expect(r["Disk#open"].visibility).toBe("private");
  });

  it("gives an alias of a delegated ancestor method that method's visibility", () => {
    const r = aliasParams({
      "a.rb": `
        class Base
          delegate :size, to: :list
          private :size
        end
        class Pool < Base
          alias :length :size
        end
      `,
    });
    expect(r["Pool#length"].visibility).toBe("private");
  });

  it("keeps Ruby's visibility beside the one `# :doc:` gives", () => {
    const r = aliasParams({
      "d.rb": `
        class Documented
          private
            def shown # :doc:
            end
            def hidden
            end
            alias :also_shown :shown
        end
        class Inheriting < Documented
          alias :still_shown :shown
        end
      `,
    });
    for (const name of ["Documented#shown", "Documented#also_shown", "Inheriting#still_shown"])
      expect(r[name]).toMatchObject({ visibility: "private", docVisibility: "public" });
    expect(r["Documented#hidden"].docVisibility ?? null).toBeNull();
  });

  it("records an `alias_method` sent to the singleton class", () => {
    const r = aliasParams({
      "t.rb": `
        class Typecast
          def self.to_number(value); end
          singleton_class.send(:alias_method, :to_percentage, :to_number)
        end
      `,
    });
    expect(r["Typecast#to_percentage"]).toMatchObject({ params: ["value"], notes: "alias" });
  });

  it("copies the target's params onto an `alias_method`", () => {
    const r = aliasParams({
      "m.rb": `
        class Foo
          def original(a, b = 1); end
          alias_method :renamed, :original
        end
      `,
    });
    expect(r["Foo#renamed"].params).toEqual(["a", "b"]);
  });

  it("buckets a singleton `alias_method` as a class method and resolves it", () => {
    // ActiveSupport::JSON pattern: `class << self; alias_method :dump, :encode; end`.
    // Both the alias and its target are class methods, so the resolver must
    // search the classMethods bucket.
    const r = aliasParams({
      "j.rb": `
        module Encoding
          class << self
            def encode(value, options = nil); end
            alias_method :dump, :encode
          end
        end
      `,
    });
    expect(r["Encoding#dump"]).toMatchObject({ params: ["value", "options"], notes: "alias" });
  });

  it("resolves a target defined in an included module", () => {
    const r = aliasParams({
      "mix.rb": `
        module Pkg
          module Delegation
            def to_ary(limit = nil); end
          end

          class Relation
            include Delegation
            alias :to_a :to_ary
          end
        end
      `,
    });
    expect(r["Pkg::Relation#to_a"]).toMatchObject({ params: ["limit"], notes: "alias" });
  });

  it("resolves an alias whose mixin target is itself an unresolved alias", () => {
    // The host's alias points at `to_ary`, which is itself only an alias inside
    // the module. Resolution must not depend on the module happening to be
    // visited before the host — hence the global fixpoint rather than a
    // per-class sweep. `zz_` sorts the module after the host to make a
    // hash-order-dependent implementation fail here.
    const r = aliasParams({
      "chain.rb": `
        module Pkg
          class Relation
            include ZzDelegation
            alias :to_a :to_ary
          end

          module ZzDelegation
            def records(limit, offset); end
            alias :to_ary :records
          end
        end
      `,
    });
    expect(r["Pkg::Relation#to_a"].params).toEqual(["limit", "offset"]);
  });

  it("resolves a target inherited from a superclass", () => {
    const r = aliasParams({
      "sup.rb": `
        class Parent
          def compute(a, b); end
        end

        class Child < Parent
          alias :calc :compute
        end
      `,
    });
    expect(r["Child#calc"].params).toEqual(["a", "b"]);
  });

  it("resolves a class-method target through `extend`", () => {
    const r = aliasParams({
      "ext.rb": `
        module Builders
          def build(scope, opts = {}); end
        end

        class Host
          extend Builders
          class << self
            alias_method :create, :build
          end
        end
      `,
    });
    expect(r["Host#create"].params).toEqual(["scope", "opts"]);
  });

  it("prefers an included module's method over the superclass's", () => {
    // Ruby inserts included modules between the class and its superclass, so
    // `Mixin#target` wins over `Parent#target`.
    const r = aliasParams({
      "order.rb": `
        class Parent
          def target(from_superclass); end
        end

        module Mixin
          def target(from_mixin, extra); end
        end

        class Child < Parent
          include Mixin
          alias :aka :target
        end
      `,
    });
    expect(r["Child#aka"].params).toEqual(["from_mixin", "extra"]);
  });

  it("prefers the last `include` statement, but the first name within one", () => {
    // ancestors == [Host, Late, EarlyA, EarlyB]: a later `include` beats an
    // earlier one, while `include EarlyA, EarlyB` puts EarlyA ahead of EarlyB.
    const r = aliasParams({
      "ancestry.rb": `
        module EarlyA
          def target(early_a); end
        end
        module EarlyB
          def target(early_b); end
        end
        module Late
          def target(late); end
        end

        class Host
          include EarlyA, EarlyB
          include Late
          alias :aka :target
        end

        class Sibling
          include EarlyA, EarlyB
          alias :aka :target
        end
      `,
    });
    expect(r["Host#aka"].params).toEqual(["late"]);
    expect(r["Sibling#aka"].params).toEqual(["early_a"]);
  });

  it("resolves an unqualified mixin lexically before the top level", () => {
    // The ActiveRecord::Relation case: `include Delegation` inside
    // `ActiveRecord::Relation` must find `ActiveRecord::Delegation`, not a
    // top-level `::Delegation`.
    const r = aliasParams({
      "lex.rb": `
        module Delegation
          def target(top_level); end
        end

        module ActiveRecord
          module Delegation
            def target(nested, other); end
          end

          class Relation
            include Delegation
            alias :aka :target
          end
        end
      `,
    });
    expect(r["ActiveRecord::Relation#aka"].params).toEqual(["nested", "other"]);
  });

  it("resolves a leading :: mixin against the top level, skipping lexical scope", () => {
    // Ruby's `::` forces an absolute lookup, so `include ::Delegation` binds to
    // top-level `Delegation` even though `ActiveRecord::Delegation` exists and
    // would win for the unqualified `include Delegation` above.
    const r = aliasParams({
      "abs.rb": `
        module Delegation
          def target(top_level); end
        end

        module ActiveRecord
          module Delegation
            def target(nested, other); end
          end

          class Relation
            include ::Delegation
            alias :aka :target
          end
        end
      `,
    });
    expect(r["ActiveRecord::Relation#aka"].params).toEqual(["top_level"]);
  });

  it("resolves a leading :: on a qualified mixin against the top level", () => {
    // `::Outer::Mixin` is `const_path_ref(top_const_ref(Outer), Mixin)` — the
    // `::` sits on the leftmost segment, so absoluteness must be detected
    // through the qualifier nesting, not just on a bare `::Foo`.
    const r = aliasParams({
      "abs_path.rb": `
        module Outer
          module Mixin
            def target(top_level); end
          end
        end

        module ActiveRecord
          module Outer
            module Mixin
              def target(nested, other); end
            end
          end

          class Relation
            include ::Outer::Mixin
            alias :aka :target
          end
        end
      `,
    });
    expect(r["ActiveRecord::Relation#aka"].params).toEqual(["top_level"]);
  });

  it("resolves a qualified mixin without :: lexically", () => {
    // The same shape as above minus the `::` — `const_path_ref(var_ref(Outer),
    // Mixin)` must still prefer the lexically nearer definition.
    const r = aliasParams({
      "rel_path.rb": `
        module Outer
          module Mixin
            def target(top_level); end
          end
        end

        module ActiveRecord
          module Outer
            module Mixin
              def target(nested, other); end
            end
          end

          class Relation
            include Outer::Mixin
            alias :aka :target
          end
        end
      `,
    });
    expect(r["ActiveRecord::Relation#aka"].params).toEqual(["nested", "other"]);
  });

  it("resolves a leading :: superclass against the top level", () => {
    const r = aliasParams({
      "abs_sup.rb": `
        class Base
          def target(top_level); end
        end

        module ActiveRecord
          class Base
            def target(nested, other); end
          end

          class Relation < ::Base
            alias :aka :target
          end
        end
      `,
    });
    expect(r["ActiveRecord::Relation#aka"].params).toEqual(["top_level"]);
  });

  it("resolves a DelegateClass(X) superclass to X", () => {
    const r = aliasParams({
      "delegate_sup.rb": `
        module ActiveModel
          module Type
            class Value
              def target(value); end
            end
          end
        end

        module ActiveRecord
          module Type
            class Serialized < DelegateClass(ActiveModel::Type::Value)
              alias :aka :target
            end
          end
        end
      `,
    });
    expect(r["ActiveRecord::Type::Serialized#aka"].params).toEqual(["value"]);
  });

  it("prefers a same-bucket definition over an inherited one", () => {
    const r = aliasParams({
      "shadow.rb": `
        module Mixin
          def target(wrong); end
        end

        class Owner
          include Mixin
          def target(right, also); end
          alias :aka :target
        end
      `,
    });
    expect(r["Owner#aka"].params).toEqual(["right", "also"]);
  });

  it("leaves an alias empty when its ancestors are outside the package", () => {
    const r = aliasParams({
      "out.rb": `
        class Orphan < SomeGem::Base
          include SomeGem::Mixin
          alias :local :elsewhere
        end
      `,
    });
    expect(r["Orphan#local"]).toMatchObject({ params: [], notes: "alias", hasAliasTarget: false });
  });

  it("follows an alias chain (alias of an alias)", () => {
    const r = aliasParams({
      "c.rb": `
        class Bar
          def base(x, y); end
          alias :mid :base
          alias :tip :mid
        end
      `,
    });
    expect(r["Bar#tip"].params).toEqual(["x", "y"]);
  });

  it("resolves a target defined in a reopened class in another file", () => {
    const r = aliasParams({
      "a-def.rb": `
        class Reopened
          def target(p); end
        end
      `,
      "b-alias.rb": `
        class Reopened
          alias :alt :target
        end
      `,
    });
    expect(r["Reopened#alt"].params).toEqual(["p"]);
  });

  it("flags an alias resolved to a zero-arg target as resolved", () => {
    // `params: []` here is the TARGET's real (empty) arity, not a placeholder —
    // `aliasResolved` is what tells arity.ts the pair is still checkable.
    const r = aliasParams({
      "z.rb": `
        class Zero
          def original; end
          alias_method :renamed, :original
        end
      `,
    });
    expect(r["Zero#renamed"]).toMatchObject({
      params: [],
      notes: "alias",
      aliasResolved: true,
    });
  });

  it("leaves an alias to a `delegate`-generated target unresolved", () => {
    // The delegate's `params: []` means "arity unknown", so an alias to it is
    // just as unknown — marking it resolved would re-arm the false mismatches
    // the arity skip removes, one hop away through the alias.
    const r = aliasParams({
      "c.rb": `
        module Pkg
          class Relation
            delegate :in_groups_of, to: :records
            alias_method :grouped, :in_groups_of
          end
        end
      `,
    });
    expect(r["Pkg::Relation#in_groups_of"]).toMatchObject({ params: [], notes: "delegate" });
    expect(r["Pkg::Relation#grouped"]).toMatchObject({ params: [], notes: "alias" });
    expect(r["Pkg::Relation#grouped"].aliasResolved).toBeFalsy();
  });

  it("records Forwardable's hash-form delegate as delegated methods", () => {
    const r = aliasParams({
      "queue.rb": `
        module Pkg
          class Queue
            extend Forwardable
            delegate empty?: :@event_queue
            delegate pop: :@event_queue
          end
        end
      `,
    });
    expect(r["Pkg::Queue#empty?"]).toMatchObject({ params: [], notes: "delegate" });
    expect(r["Pkg::Queue#pop"]).toMatchObject({ params: [], notes: "delegate" });
  });

  it("names a delegate by its `prefix:`", () => {
    const r = aliasParams({
      "archivable.rb": `
        module Pkg
          module Archivable
            delegate :present?, to: :password, prefix: true
            delegate :size, to: :archive, prefix: :old
            delegate :name, to: :owner, prefix: false
          end
        end
      `,
    });
    expect(r["Pkg::Archivable#password_present?"]).toMatchObject({ notes: "delegate" });
    expect(r["Pkg::Archivable#old_size"]).toMatchObject({ notes: "delegate" });
    expect(r["Pkg::Archivable#name"]).toMatchObject({ notes: "delegate" });
    expect(r["Pkg::Archivable#present?"]).toBeUndefined();
  });

  it("leaves an alias to an out-of-package target empty (best effort)", () => {
    const r = aliasParams({
      "u.rb": `
        class Lonely
          alias :gone :inherited_from_elsewhere
        end
      `,
    });
    expect(r["Lonely#gone"]).toMatchObject({ params: [], notes: "alias" });
    // Never resolved — the flag stays unset (the test driver renders nil as null).
    expect(r["Lonely#gone"].aliasResolved).toBeFalsy();
  });

  // The `notes` tag is the CONTRACT the arity check keys off (arity.ts
  // `isForwardingRubyEntry` drops these pairs). Renaming the tag here without
  // updating that predicate would silently re-arm ~22 false mismatches, so the
  // exact string is pinned on both forwarding kinds.
  it("tags a `delegate`-generated method with empty placeholder params", () => {
    const r = aliasParams({
      "d.rb": `
        module Pkg
          module Querying
            delegate :create_or_find_by, :in_groups_of, to: :all
          end
        end
      `,
    });
    expect(r["Pkg::Querying#create_or_find_by"]).toMatchObject({
      params: [],
      notes: "delegate",
    });
    expect(r["Pkg::Querying#in_groups_of"]).toMatchObject({ params: [], notes: "delegate" });
  });

  it("records `delegate_missing_to`'s generated respond_to_missing? and method_missing", () => {
    const r = aliasParams({
      "one.rb": `
        module Pkg
          class One
            delegate_missing_to :attachment, allow_nil: true
          end
        end
      `,
    });
    expect(r["Pkg::One#respond_to_missing?"]).toMatchObject({
      params: ["name", "include_private"],
      notes: "delegate_missing_to",
    });
    expect(r["Pkg::One#method_missing"]).toMatchObject({ notes: "delegate_missing_to" });
    expect(r["Pkg::One#method_missing"].params[0]).toBe("method");
  });

  it("reads a quoted symbol with no interpolation as a delegated name", () => {
    const r = aliasParams({
      "d.rb": `
        module Pkg
          class Name
            delegate :=~, :"!~", :"a#{b}", to: :name
          end
        end
      `,
    });
    expect(r["Pkg::Name#=~"]).toMatchObject({ notes: "delegate" });
    expect(r["Pkg::Name#!~"]).toMatchObject({ notes: "delegate" });
    expect(Object.keys(r)).toEqual(["Pkg::Name#=~", "Pkg::Name#!~"]);
  });

  // Forwardable's `def_delegators :@errors, :each, …` (activemodel errors.rb:103)
  // is the other generated-forwarding form. The accessor is the leading ivar
  // symbol and is NOT a generated method; every symbol after it is.
  it("records each `def_delegators` symbol after the ivar accessor", () => {
    const r = aliasParams({
      "e.rb": `
        module Pkg
          class Errors
            extend Forwardable
            def_delegators :@errors, :each, :clear, :empty?, :size, :uniq!
          end
        end
      `,
    });
    expect(r["Pkg::Errors#each"]).toMatchObject({ params: [], notes: "delegate" });
    expect(r["Pkg::Errors#uniq!"]).toMatchObject({ params: [], notes: "delegate" });
    expect(r["Pkg::Errors#empty?"]).toMatchObject({ params: [], notes: "delegate" });
    expect(r["Pkg::Errors#@errors"]).toBeUndefined();
  });

  it("drops a reader-name accessor of `def_delegator`", () => {
    const r = aliasParams({
      "e.rb": `
        module Pkg
          class Strategy
            extend Forwardable
            def_delegator :request, :params
          end
        end
      `,
    });
    expect(Object.keys(r)).toEqual(["Pkg::Strategy#params"]);
  });

  it("records only the alias of a three-argument `def_delegator`", () => {
    const r = aliasParams({
      "e.rb": `
        module Pkg
          class Synchronizer
            extend Forwardable
            def_delegator :@local, :boolean, :local_boolean
          end
        end
      `,
    });
    expect(Object.keys(r)).toEqual(["Pkg::Synchronizer#local_boolean"]);
  });
});

describe(
  "Ruby extractor umbrella and entry-file scanning",
  { timeout: RUBY_SUBPROCESS_TIMEOUT_MS },
  () => {
    const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

    // Lay out a package libPath with a `base.rb` and a sibling top-level file
    // one level above it, walk the package, then either scan the top-level file
    // as an umbrella or walk it as the package's `libEntryFile`.
    function scanWith(
      baseSrc: string,
      topSrc: string,
      mode: "umbrella" | "entry",
    ): Record<string, ClassEntry> {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "umbrella-rb-"));
      try {
        const libPath = path.join(root, "active_record");
        const top = path.join(root, "active_record.rb");
        fs.mkdirSync(libPath, { recursive: true });
        fs.writeFileSync(path.join(libPath, "base.rb"), baseSrc);
        fs.writeFileSync(top, topSrc);
        const walkTop =
          mode === "umbrella"
            ? `ex.scan_umbrella_file(${JSON.stringify(top)}, ${JSON.stringify(libPath)})`
            : `ex.process_file(${JSON.stringify(top)}, ${JSON.stringify(root)})`;
        const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(libPath)}, "base.rb"), ${JSON.stringify(libPath)})
        ${walkTop}
        out = {}
        (ex.classes.merge(ex.modules)).each do |fqn, info|
          out[fqn] = { classMethods: info[:classMethods], instanceMethods: info[:instanceMethods], file: info[:file] }
        end
        puts JSON.generate(out)
      `;
        const stdout = execFileSync("ruby", ["-e", driver], { encoding: "utf-8" });
        return JSON.parse(stdout);
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    }

    interface ClassEntry {
      classMethods: { name: string; file: string }[];
      instanceMethods: { name: string; visibility: string }[];
      file: string;
    }

    const BASE_SRC = `
    module ActiveRecord
      class Base
        def save; end
      end
    end
  `;

    const CONFIG_SRC = `
      module ActiveRecord
        singleton_class.attr_accessor :example_accessor
        class << self
          attr_reader :example_reader
        end
        def self.eager_load!; end
      end
    `;

    it("records an entry file's module-level singleton config on the module, at that file", () => {
      const out = scanWith(BASE_SRC, CONFIG_SRC, "entry");
      const mod = out["ActiveRecord"].classMethods;
      expect(mod.map((m) => m.name)).toEqual(
        expect.arrayContaining([
          "example_accessor",
          "example_accessor=",
          "example_reader",
          "eager_load!",
        ]),
      );
      for (const m of mod) expect(m.file).toBe("active_record.rb");
      expect(out["ActiveRecord::Base"].classMethods).toEqual([]);
    });

    it("harvests no singleton config or methods from an umbrella scan", () => {
      const out = scanWith(BASE_SRC, CONFIG_SRC, "umbrella");
      expect(out["ActiveRecord::Base"].classMethods).toEqual([]);
      expect(out["ActiveRecord"].classMethods).toEqual([]);
    });

    it("keeps an umbrella scan free of nested definitions", () => {
      const out = scanWith(
        BASE_SRC,
        `
      module ActiveRecord
        module Facade
          def translate(key, **options); end
        end

        def self.reserve_key(key); end
      end
    `,
        "umbrella",
      );
      expect(out["ActiveRecord::Facade"].instanceMethods).toEqual([]);
      expect(out["ActiveRecord"].classMethods).toEqual([]);
    });
  },
);

describe(
  "Ruby extractor body digest (source-hash pinning)",
  { timeout: RUBY_SUBPROCESS_TIMEOUT_MS },
  () => {
    const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

    // Returns a map of "<fqn>#<method>" -> bodyDigest for the given fixtures.
    function rubyDigests(fixtures: Record<string, string>): Record<string, string | undefined> {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "digest-rb-"));
      try {
        for (const [rel, src] of Object.entries(fixtures)) {
          const p = path.join(dir, rel);
          fs.mkdirSync(path.dirname(p), { recursive: true });
          fs.writeFileSync(p, src);
        }
        const rels = JSON.stringify(Object.keys(fixtures));
        const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        JSON.parse(${JSON.stringify(rels)}).each do |rel|
          ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)})
        end
        out = {}
        ex.classes.each do |fqn, info|
          (info[:instanceMethods] + info[:classMethods]).each do |m|
            out["#{fqn}##{m[:name]}"] = m[:bodyDigest]
          end
        end
        puts JSON.generate(out)
      `;
        const stdout = execFileSync("ruby", ["-e", driver], { encoding: "utf-8" });
        return JSON.parse(stdout);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    it("emits a body digest for each method", () => {
      const d = rubyDigests({
        "foo.rb": `
        class Foo
          def save
            run_callbacks(:save)
          end
        end
      `,
      });
      expect(d["Foo#save"]).toMatch(/^[0-9a-f]{16}$/);
    });

    it("is unchanged by indentation, blank-line, and comment churn", () => {
      const base = rubyDigests({
        "a.rb": `
        class Foo
          def save
            validate!
            run_callbacks(:save)
          end
        end
      `,
      });
      const churned = rubyDigests({
        "a.rb": `
        class Foo
          def save
                # a leading comment
                validate!


                run_callbacks(:save) # trailing comment
          end
        end
      `,
      });
      expect(churned["Foo#save"]).toBe(base["Foo#save"]);
    });

    it("changes when the body's code changes (drift)", () => {
      const base = rubyDigests({
        "a.rb": `
        class Foo
          def save
            run_callbacks(:save)
          end
        end
      `,
      });
      const edited = rubyDigests({
        "a.rb": `
        class Foo
          def save
            run_callbacks(:create)
          end
        end
      `,
      });
      expect(edited["Foo#save"]).not.toBe(base["Foo#save"]);
    });
  },
);

// Per-method source lines let consumers (the file-structure method-order
// manifest) interleave classMethods back into Rails source order instead of
// appending them after instanceMethods — which inverts every Rails file that
// opens with a `class << self` block (active_model/attribute.rb:7-24).
describe("Ruby extractor method source lines", { timeout: RUBY_SUBPROCESS_TIMEOUT_MS }, () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  // Returns "<fqn>#<method>" -> [bucket, line].
  function rubyLines(src: string): Record<string, [string, number]> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lines-rb-"));
    try {
      fs.writeFileSync(path.join(dir, "a.rb"), src);
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "a.rb"), ${JSON.stringify(dir)})
        out = {}
        ex.classes.each do |fqn, info|
          %i[instanceMethods classMethods].each do |bucket|
            info[bucket].each { |m| out["#{fqn}##{m[:name]}"] = [bucket.to_s, m[:line]] }
          end
        end
        puts JSON.generate(out)
      `;
      return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("records a leading `class << self` block ahead of the instance methods", () => {
    const lines = rubyLines(
      [
        "class Attribute",
        "  class << self",
        "    def from_database(value)",
        "      new(value)",
        "    end",
        "  end",
        "",
        "  attr_reader :value",
        "",
        "  def initialize(value)",
        "    @value = value",
        "  end",
        "end",
      ].join("\n"),
    );
    expect(lines["Attribute#from_database"]).toEqual(["classMethods", 3]);
    expect(lines["Attribute#value"]).toEqual(["instanceMethods", 8]);
    expect(lines["Attribute#initialize"]).toEqual(["instanceMethods", 10]);
  });

  it("records a line for `def self.` singleton methods and aliases", () => {
    const lines = rubyLines(
      [
        "class Foo",
        "  def bar",
        "  end",
        "",
        "  alias baz bar",
        "",
        "  def self.qux",
        "  end",
        "end",
      ].join("\n"),
    );
    expect(lines["Foo#bar"]).toEqual(["instanceMethods", 2]);
    expect(lines["Foo#baz"]).toEqual(["instanceMethods", 5]);
    expect(lines["Foo#qux"]).toEqual(["classMethods", 7]);
  });
});

describe(
  "Ruby extractor option-key const expansion",
  { timeout: RUBY_SUBPROCESS_TIMEOUT_MS },
  () => {
    const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

    // Returns a map of "<fqn>#<method>" -> the method's expanded option_keys.
    function optionKeys(
      fixtures: Record<string, string>,
    ): Record<string, string[] | null | undefined> {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "optkeys-rb-"));
      try {
        for (const [rel, src] of Object.entries(fixtures)) {
          const p = path.join(dir, rel);
          fs.mkdirSync(path.dirname(p), { recursive: true });
          fs.writeFileSync(p, src);
        }
        const rels = JSON.stringify(Object.keys(fixtures));
        const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        JSON.parse(${JSON.stringify(rels)}).each do |rel|
          ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)})
        end
        out = {}
        (ex.classes.to_a + ex.modules.to_a).each do |fqn, info|
          (info[:instanceMethods] + info[:classMethods]).each do |m|
            out["#{fqn}##{m[:name]}"] = m[:option_keys]
          end
        end
        puts JSON.generate(out)
      `;
        const stdout = execFileSync("ruby", ["-e", driver], { encoding: "utf-8" });
        return JSON.parse(stdout);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    it("binds a leading :: option-key const to the top level, not a nested const", () => {
      const r = optionKeys({
        "abs_opt.rb": `
        module Foo
          KEYS = [:top_a, :top_b]
        end

        module Bar
          module Foo
            KEYS = [:nested_a, :nested_b]
          end

          class Rel
            def build(options = {})
              options.assert_valid_keys(::Foo::KEYS)
            end
          end
        end
      `,
      });
      expect(r["Bar::Rel#build"]).toEqual(["top_a", "top_b"]);
    });

    it("reads the keys of a values_at and of a compound assignment", () => {
      const r = optionKeys({
        "reads.rb": `
        class Rel
          def add_enum_value(type_name, value, **options)
            before, after = options.values_at(:before, :after)
            options[:if_not_exists]
          end

          def change_column(table_name, **options)
            options[:precision] ||= nil
            options[:_skip] = true
            options[:null] = false
          end
        end
      `,
      });
      expect(r["Rel#add_enum_value"]).toEqual(["after", "before", "if_not_exists"]);
      expect(r["Rel#change_column"]).toEqual(["precision"]);
    });

    it("follows a local copied from the options hash", () => {
      const r = optionKeys({
        "copies.rb": `
        class Mapper
          def map_match(paths, options)
            route_options = options.dup
            get_to_from_path(route_options[:action])
            trimmed = options.except(:via).merge(on: nil)
            trimmed[:anchor]
            other = paths.dup
            other[:not_a_key]
            merged = defaults.merge(options)
            merged[:merged]
            blocked = options.merge(a) { |k| k }
            blocked[:blocked]
            route_options = paths.first
            route_options[:reassigned]
          end
        end
      `,
      });
      expect(r["Mapper#map_match"]).toEqual(["action", "anchor", "blocked", "merged"]);
    });
  },
);

describe("Ruby extractor file constants", { timeout: RUBY_SUBPROCESS_TIMEOUT_MS }, () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  function rubyFileConstants(src: string): Record<string, { kind: string }> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "consts-rb-"));
    try {
      fs.writeFileSync(path.join(dir, "adapter.rb"), src);
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "adapter.rb"), ${JSON.stringify(dir)})
        puts JSON.generate(ex.file_constants["adapter.rb"] || {})
      `;
      return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("records non-literal constants as expr so the name index is complete", () => {
    const c = rubyFileConstants(`
      class Adapter
        ER_DUP_ENTRY = 1062
        NATIVE_DATABASE_TYPES = { primary_key: "bigserial primary key" }
        VALID_OPTIONS = [:class_name, :foreign_key].freeze
      end
    `);
    expect(c["ER_DUP_ENTRY"]).toEqual({ kind: "int", value: "1062" });
    // Names extra-surface scoring needs; the literal diff skips "expr" values.
    expect(c["NATIVE_DATABASE_TYPES"]).toEqual({ kind: "expr" });
    expect(c["VALID_OPTIONS"]).toEqual({ kind: "expr" });
  });

  // connection_adapters/abstract/schema_definitions.rb:79 assigns OPTION_NAMES
  // this way inside a `Struct.new do ... end` body.
  it("records a `self::CONST =` assignment", () => {
    const c = rubyFileConstants(`
      ColumnDefinition = Struct.new(:name) do
        self::OPTION_NAMES = [:limit, :precision]
      end
    `);
    expect(c["OPTION_NAMES"]).toEqual({ kind: "expr" });
  });

  it("records a bare constant reference as an alias with its target and namespace", () => {
    const c = rubyFileConstants(`
      module ActiveRecord
        module Type
          Value = ActiveModel::Type::Value
          Root = ::Object
          Registry = AdapterSpecificRegistry.new
        end
      end
    `);
    expect(c["Value"]).toEqual({
      kind: "alias",
      target: "ActiveModel::Type::Value",
      namespace: "ActiveRecord::Type",
    });
    expect(c["Root"]).toEqual({
      kind: "alias",
      target: "::Object",
      namespace: "ActiveRecord::Type",
    });
    expect(c["Registry"]).toEqual({ kind: "expr" });
  });
});

describe(
  "Ruby extractor metaprogrammed method surface",
  { timeout: RUBY_SUBPROCESS_TIMEOUT_MS },
  () => {
    const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

    type MetaMethod = {
      name: string;
      notes?: string;
      visibility: string;
      params: { kind: string }[];
      calls?: string[];
      callArgs?: { name: string; args: string[] }[];
      skeleton?: string[];
      bodyDigest?: string;
    };

    // Returns "<fqn>" -> instance methods, so a test can assert both the
    // generated names and the params lifted off the define_method block.
    function metaMethods(src: string): Record<string, MetaMethod[]> {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meta-rb-"));
      try {
        fs.writeFileSync(path.join(dir, "meta.rb"), src);
        const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "meta.rb"), ${JSON.stringify(dir)})
        ex.dedupe_define_methods!
        out = {}
        (ex.classes.to_a + ex.modules.to_a).each do |fqn, info|
          out[fqn] = info[:instanceMethods]
          out["#{fqn}.self"] = info[:classMethods]
        end
        puts JSON.generate(out)
      `;
        return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    it("records define_method with a literal name", () => {
      const m = metaMethods(`
      module Engine
        define_method(:railtie_routes_url_helpers) { |include_path_helpers = true| nil }
        define_method "railtie_helpers_paths" do
          nil
        end
      end
    `);
      const names = m["Engine"].map((x) => x.name);
      expect(names).toContain("railtie_routes_url_helpers");
      expect(names).toContain("railtie_helpers_paths");
      const urlHelpers = m["Engine"].find((x) => x.name === "railtie_routes_url_helpers")!;
      expect(urlHelpers.notes).toBe("define_method");
      // The block's params are the generated method's params.
      expect(urlHelpers.params.map((p) => p.kind)).toEqual(["optional"]);
    });

    it("unrolls an each over a %w list mapped through collect(&:to_sym)", () => {
      const m = metaMethods(`
      class TimeCursor
        %w[ year wday_in_month ]
          .collect(&:to_sym).each { |k| define_method(k) { @t.send(k) } }
      end
    `);
      expect(m["TimeCursor"].map((x) => x.name)).toEqual(["year", "wday_in_month"]);
    });

    it("hosts a `CONST = Class.new do … end` body on the anonymous class", () => {
      const m = metaMethods(`
      class TestRequest
        ENCODER = Class.new do
          def should_multipart?(params); end
        end.new
        def assign_parameters; end
      end
    `);
      expect(m["TestRequest"].map((x) => x.name)).toEqual(["assign_parameters"]);
      expect(m["TestRequest::ENCODER"].map((x) => x.name)).toEqual(["should_multipart?"]);
    });

    it("synthesizes the accessors and initialize a Struct.new superclass generates", () => {
      const m = metaMethods(`
      module Arel
        class Attribute < Struct.new :relation, :name
          def type_caster
            relation.type_for_attribute(name)
          end
        end
      end
    `);
      expect(m["Arel::Attribute"].map((x) => x.name).sort()).toEqual([
        "initialize",
        "name",
        "name=",
        "relation",
        "relation=",
        "type_caster",
      ]);
      const init = m["Arel::Attribute"].find((x) => x.name === "initialize")!;
      expect(init.params).toEqual([
        { name: "relation", kind: "optional", default: "..." },
        { name: "name", kind: "optional", default: "..." },
      ]);
      const reader = m["Arel::Attribute"].find((x) => x.name === "relation")!;
      expect(reader.params).toEqual([]);
    });

    it("synthesizes keyword params for a keyword_init Struct's initialize", () => {
      const m = metaMethods(`
      module ActiveSupport
        class Report < Struct.new(:error, :severity, keyword_init: true)
        end
      end
    `);
      const init = m["ActiveSupport::Report"].find((x) => x.name === "initialize")!;
      expect(init.params).toEqual([
        { name: "error", kind: "keyword", default: "..." },
        { name: "severity", kind: "keyword", default: "..." },
      ]);
    });

    it("synthesizes the accessors a `CONST = Struct.new(...) do ... end` generates", () => {
      const m = metaMethods(`
      module Arel
        Edge = Struct.new(:name, :from) do
          def to_s
            name
          end
        end
      end
    `);
      expect(m["Arel::Edge"].map((x) => x.name).sort()).toEqual([
        "from",
        "from=",
        "initialize",
        "name",
        "name=",
        "to_s",
      ]);
    });

    it("synthesizes the accessors a scoped `Mod::CONST = Struct.new(...) do ... end` generates", () => {
      const m = metaMethods(`
      ViteRuby::Build = Struct.new(:success, :digest, keyword_init: true) do
        def stale?
          digest
        end
      end
    `);
      expect(m["ViteRuby::Build"].map((x) => x.name).sort()).toEqual([
        "digest",
        "digest=",
        "initialize",
        "stale?",
        "success",
        "success=",
      ]);
    });

    it("synthesizes the accessors a `Struct.new(*CONST)` superclass generates", () => {
      const m = metaMethods(`
      module I18n
        module Locale
          module Tag
            RFC4646_SUBTAGS = [ :language, :script, :region ]

            class Rfc4646 < Struct.new(*RFC4646_SUBTAGS)
            end
          end
        end
      end
    `);
      expect(m["I18n::Locale::Tag::Rfc4646"].map((x) => x.name).sort()).toEqual([
        "initialize",
        "language",
        "language=",
        "region",
        "region=",
        "script",
        "script=",
      ]);
    });

    it("lets a class-body definition override the Struct accessor it shadows", () => {
      const m = metaMethods(`
      module I18n
        module Locale
          module Tag
            RFC4646_SUBTAGS = [ :language, :region, :variant ]
            RFC4646_FORMATS = { :language => :downcase, :region => :upcase }

            class Rfc4646 < Struct.new(*RFC4646_SUBTAGS)
              RFC4646_FORMATS.each do |name, format|
                define_method(name) { self[name].send(format) unless self[name].nil? }
              end

              def variant
                self[:variant]
              end
            end
          end
        end
      end
    `);
      const byName = new Map(m["I18n::Locale::Tag::Rfc4646"].map((x) => [x.name, x]));
      expect(byName.get("language")!.notes).toBe("define_method");
      expect(byName.get("region")!.notes).toBe("define_method");
      expect(byName.get("variant")!.notes).toBeUndefined();
      // The writers the struct generates have nothing shadowing them.
      expect(byName.get("language=")!.notes).toBe("struct");
      // One entry per name — the shadowed struct accessors are gone, not
      // duplicated alongside the definitions that override them.
      expect(m["I18n::Locale::Tag::Rfc4646"].filter((x) => x.name === "language")).toHaveLength(1);
    });

    it("lets a literal def in the struct block override the synthesized initialize", () => {
      const m = metaMethods(`
      module ActiveRecord
        MigrationProxy = Struct.new(:name, :version, :filename, :scope) do
          def initialize(name, version, filename, scope)
            super
            @migration = nil
          end

          def basename
            File.basename(filename)
          end
        end
      end
    `);
      const inits = m["ActiveRecord::MigrationProxy"].filter((x) => x.name === "initialize");
      // One entry, and it is the body's own def: the struct's synthesized
      // initialize takes the members as optional positionals, the real one
      // takes them as required.
      expect(inits).toHaveLength(1);
      expect(inits[0].notes).toBeUndefined();
      expect(inits[0].params).toEqual([
        { name: "name", kind: "required" },
        { name: "version", kind: "required" },
        { name: "filename", kind: "required" },
        { name: "scope", kind: "required" },
      ]);
      // The accessors nothing overrides are untouched.
      expect(m["ActiveRecord::MigrationProxy"].find((x) => x.name === "version")!.notes).toBe(
        "struct",
      );
    });

    it("unrolls a literal-array each loop whose template is a class_eval def", () => {
      const m = metaMethods(`
      module ActiveSupport
        class TimeWithZone
          %w(year mon wday).each do |method_name|
            class_eval <<-EOV, __FILE__, __LINE__ + 1
              def #{method_name}
                time.#{method_name}
              end
            EOV
          end
        end
      end
    `);
      expect(m["ActiveSupport::TimeWithZone"].map((x) => x.name)).toEqual(["year", "mon", "wday"]);
    });

    it("records one method for a template that names its def again in a comment", () => {
      const m = metaMethods(`
      class Shelf
        %w(push pop).each do |name|
          class_eval <<-CODE, __FILE__, __LINE__ + 1
            # def #{name} *books
            def #{name}(book)
              @books.#{name}(book)
            end
          CODE
        end
      end
    `);
      expect(m["Shelf"].map((x) => x.name)).toEqual(["push", "pop"]);
    });

    it("records the parameters of a class_eval heredoc def with an interpolated name", () => {
      const m = metaMethods(`
      module ActionController
        class LogSubscriber
          %w(write_fragment exist_fragment?).each do |method|
            class_eval <<-METHOD, __FILE__, __LINE__ + 1
              def #{method}(event)
                return unless ActionController::Base.enable_fragment_cache_logging
              end
            METHOD
          end
        end
      end
    `);
      expect(m["ActionController::LogSubscriber"].map((x) => [x.name, x.params])).toEqual([
        ["write_fragment", [{ name: "event", kind: "required" }]],
        ["exist_fragment?", [{ name: "event", kind: "required" }]],
      ]);
    });

    it("records the parameter name of a class_eval heredoc writer def", () => {
      const m = metaMethods(`
      module ActiveSupport
        class Options
          %w(level).each do |name|
            class_eval <<-EOV, __FILE__, __LINE__ + 1
              def #{name}=(new_level)
                @#{name} = new_level
              end
            EOV
          end
        end
      end
    `);
      expect(m["ActiveSupport::Options"].map((x) => [x.name, x.params])).toEqual([
        ["level=", [{ name: "new_level", kind: "required" }]],
      ]);
    });

    it("keeps the literal suffix a class_eval def name carries after the loop variable", () => {
      const m = metaMethods(`
      module ActionDispatch
        module Routing
          module PolymorphicRoutes
            %w(edit new).each do |action|
              module_eval <<-EOT, __FILE__, __LINE__ + 1
                def #{action}_polymorphic_url(record_or_hash, options = {})
                  nil
                end

                def #{action}_polymorphic_path(record_or_hash, options = {})
                  nil
                end
              EOT
            end
          end
        end
      end
    `);
      expect(m["ActionDispatch::Routing::PolymorphicRoutes"].map((x) => x.name)).toEqual([
        "edit_polymorphic_url",
        "edit_polymorphic_path",
        "new_polymorphic_url",
        "new_polymorphic_path",
      ]);
    });

    it("unrolls a constant-array class_eval loop that has no case name mapping", () => {
      const m = metaMethods(`
      module ActiveRecord
        class Migration
          class CommandRecorder
            ReversibleAndIrreversibleMethods = [:create_table, :add_column]

            ReversibleAndIrreversibleMethods.each do |method|
              class_eval <<-EOV, __FILE__, __LINE__ + 1
                def #{method}(*args, &block)
                  record(:"#{method}", args, &block)
                end
              EOV
              ruby2_keywords(method)
            end
          end
        end
      end
    `);
      expect(m["ActiveRecord::Migration::CommandRecorder"].map((x) => x.name)).toEqual([
        "create_table",
        "add_column",
      ]);
    });

    it("resolves a bare loop constant to the enclosing class's own before a same-named one", () => {
      const m = metaMethods(`
      class Thor
        class Argument
          VALID_TYPES = [:numeric, :string]
        end

        class Option < Argument
          VALID_TYPES = [:boolean, :numeric, :string]

          VALID_TYPES.each do |type|
            class_eval <<-RUBY, __FILE__, __LINE__ + 1
              def #{type}?
                self.type == #{type.inspect}
              end
            RUBY
          end
        end
      end
    `);
      expect(m["Thor::Option"].map((x) => x.name)).toEqual(["boolean?", "numeric?", "string?"]);
    });

    // The class_eval-with-a-string-template half of RFC 0126: the template is
    // re-parsed per member so the generated body reaches record_body_facts the
    // way a literal `def`'s does. `command_recorder.rb:125-131` is the live
    // population — 43 methods whose body is `record(:"#{method}", args, &block)`.
    it("records the calls a class_eval template body makes", () => {
      const m = metaMethods(`
      module ActiveRecord
        class Migration
          class CommandRecorder
            ReversibleAndIrreversibleMethods = [:create_table, :add_column]

            ReversibleAndIrreversibleMethods.each do |method|
              class_eval <<-EOV, __FILE__, __LINE__ + 1
                def #{method}(*args, &block)
                  record(:"#{method}", args, &block)
                end
              EOV
            end
          end
        end
      end
    `);
      const created = m["ActiveRecord::Migration::CommandRecorder"].find(
        (x) => x.name === "create_table",
      )!;
      expect(created.calls).toEqual(["record"]);
      expect(created.callArgs?.[0]).toMatchObject({
        name: "record",
        args: ["sym:create_table", "id:args"],
      });
      expect(created.skeleton).toEqual(["ref:record"]);
      expect(created.bodyDigest).toBeTypeOf("string");
      // Each member gets its OWN body: the symbol argument follows the name.
      expect(
        m["ActiveRecord::Migration::CommandRecorder"].find((x) => x.name === "add_column")!
          .callArgs?.[0].args,
      ).toEqual(["sym:add_column", "id:args"]);
    });

    it("records no body facts for a class_eval template that does not parse standalone", () => {
      const m = metaMethods(`
      module Sample
        [:alpha, :beta].each do |name|
          class_eval <<-EOV, __FILE__, __LINE__ + 1
            def #{name}
              record(:#{name})
            end
            end
          EOV
        end
      end
    `);
      const alpha = m["Sample"].find((x) => x.name === "alpha")!;
      expect(alpha.notes).toBe("class_eval");
      expect(alpha.calls).toBeUndefined();
      expect(alpha.bodyDigest).toBeUndefined();
    });

    it("unrolls a constant-array each loop whose template is a define_method", () => {
      const m = metaMethods(`
      module Sample
        NAMES = [:alpha, :beta]

        NAMES.each do |name|
          define_method(name) { nil }
        end
      end
    `);
      expect(m["Sample"].map((x) => x.name)).toEqual(["alpha", "beta"]);
    });

    it("unrolls a constant-hash each loop over the hash's keys", () => {
      const m = metaMethods(`
      module I18n
        module Locale
          module Tag
            RFC4646_FORMATS = { :language => :downcase, :region => :upcase }

            class Rfc4646
              RFC4646_FORMATS.each do |name, format|
                define_method(name) { self[name].send(format) unless self[name].nil? }
              end
            end
          end
        end
      end
    `);
      expect(m["I18n::Locale::Tag::Rfc4646"].map((x) => x.name)).toEqual(["language", "region"]);
    });

    it("takes a label-spelled hash constant's keys, and rejects a hash with a non-symbol key", () => {
      const m = metaMethods(`
      module Sample
        FORMATS = { language: :downcase, region: :upcase }
        MIXED = { language: :downcase, "region" => :upcase }

        FORMATS.each { |name, format| define_method(name) { nil } }
        MIXED.each { |name, format| define_method("mixed_#{name}") { nil } }
      end
    `);
      expect(m["Sample"].map((x) => x.name)).toEqual(["language", "region"]);
    });

    it("leaves a define_method loop whose name source does not resolve unrecorded", () => {
      const m = metaMethods(`
      module Sample
        UNKNOWN = compute_list
        UNKNOWN.each do |name|
          define_method(name) { nil }
        end

        MIXED = [:alpha, SOME_CONST]
        MIXED.each do |name|
          define_method(name) { nil }
        end

        def kept
          nil
        end
      end
    `);
      expect(m["Sample"].map((x) => x.name)).toEqual(["kept"]);
    });

    it("unrolls a literal-array each loop that interpolates the loop variable", () => {
      const m = metaMethods(`
      module ClassMethods
        [:before, :after, :around].each do |callback|
          define_method "#{callback}_action" do |*names, &blk|
            nil
          end

          define_method "skip_#{callback}_action" do |*names|
            nil
          end

          alias_method :"append_#{callback}_action", :"#{callback}_action"
        end
      end
    `);
      const names = m["ClassMethods"].map((x) => x.name);
      expect(names).toEqual([
        "before_action",
        "after_action",
        "around_action",
        "skip_before_action",
        "skip_after_action",
        "skip_around_action",
        "append_before_action",
        "append_after_action",
        "append_around_action",
      ]);
      const beforeAction = m["ClassMethods"].find((x) => x.name === "before_action")!;
      expect(beforeAction.params.map((p) => p.kind)).toEqual(["rest", "block"]);
      const appendBefore = m["ClassMethods"].find((x) => x.name === "append_before_action")!;
      expect(appendBefore.notes).toBe("alias");
    });

    it("credits attr_accessor(*CONST) and a CONST.each delegate loop over a symbol-array constant", () => {
      const m = metaMethods(`
      class Context
        PROPERTIES = %i[ key_provider message_serializer ]

        attr_accessor(*PROPERTIES)
      end

      module Configurable
        Context::PROPERTIES.each do |name|
          delegate name, to: :context
        end
      end
    `);
      expect(m["Context"].map((x) => x.name)).toEqual([
        "key_provider",
        "key_provider=",
        "message_serializer",
        "message_serializer=",
      ]);
      expect(m["Configurable"].map((x) => [x.name, x.notes])).toEqual([
        ["key_provider", "delegate"],
        ["message_serializer", "delegate"],
      ]);
    });

    it("credits a CONST.each define_method loop over a %w constant, renamed by tr", () => {
      const m = metaMethods(`
      class Tool
        CREATION_OPERATORS = %w[xc radial-gradient]

        CREATION_OPERATORS.each do |operator|
          define_method(operator.tr('-', '_')) do |value = nil|
            self
          end
        end
      end
    `);
      expect(m["Tool"].map((x) => [x.name, x.notes])).toEqual([
        ["xc", "define_method"],
        ["radial_gradient", "define_method"],
      ]);
    });

    it("credits each call of a same-class define_method macro", () => {
      const m = metaMethods(`
      class Image
        def self.attribute(name, key = name.to_s)
          define_method(name) do |*args|
            @info[key, *args]
          end
        end

        attribute :type, "format"
        attribute :width
      end
    `);
      expect(m["Image"].map((x) => [x.name, x.notes])).toEqual([
        ["type", "define_method_macro"],
        ["width", "define_method_macro"],
      ]);
    });

    it("records both block-less define_method shapes exactly once", () => {
      // Bare command (action_view/layouts.rb:311's shape) and parenthesized
      // (rack/utils.rb:183's). The block forms below must not be recorded twice
      // by the generic descent re-reaching process_command / method_add_arg.
      const m = metaMethods(`
      module Shapes
        define_method :from_proc, &_layout
        define_method(:from_method, Kernel.instance_method(:inspect))
        define_method :with_do_block do |a|
          nil
        end
        define_method(:with_brace_block) { |a| nil }
      end
    `);
      expect(m["Shapes"].map((x) => x.name)).toEqual([
        "from_proc",
        "from_method",
        "with_do_block",
        "with_brace_block",
      ]);
      // Only the block forms can supply params; the block-less ones stay empty.
      expect(m["Shapes"].map((x) => x.params.length)).toEqual([0, 0, 1, 1]);
    });

    it("records a command-form `protected attr_accessor` as protected methods", () => {
      const m = metaMethods(`
      class C
        protected attr_accessor :controller
        protected attr_reader :options
        def shown; end
      end
    `);
      expect(m["C"].map((x) => [x.name, x.visibility])).toEqual([
        ["controller", "protected"],
        ["controller=", "protected"],
        ["options", "protected"],
        ["shown", "public"],
      ]);
    });

    it("records a `Puma::Plugin.create` block as the class named after its file", () => {
      const m = metaMethods(`
      Puma::Plugin.create do
        def start(launcher); end

        private

        def run_ssr_loop; end
      end
    `);
      expect(m["MetaPlugin"].map((x) => [x.name, x.visibility])).toEqual([
        ["start", "public"],
        ["run_ssr_loop", "private"],
      ]);
    });

    it("makes the singleton methods `private_class_method` names private", () => {
      const m = metaMethods(`
      class Builder
        def self.build; end
        def self.macro; end
        def self.scope; end
        def macro; end
        private_class_method :macro, :build
        private_class_method(:scope)
        private_class_method def self.inline(a); end
        def self.last; end
        private
        def self.after_private; end
      end
    `);
      const hidden = (key: string) =>
        m[key].filter((x) => x.visibility !== "public").map((x) => x.name);
      expect(hidden("Builder.self")).toEqual(["build", "macro", "scope", "inline"]);
      expect(hidden("Builder")).toEqual([]);
    });

    it("records the names `private_constant` is given", () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "private-constant-rb-"));
      try {
        fs.writeFileSync(
          path.join(dir, "collector.rb"),
          `
          class Collector
            ROWS = [].freeze
            MISSING = Object.new.freeze
            private_constant :MISSING
          end
        `,
        );
        const driver = `
          require_relative ${JSON.stringify(RUBY_SCRIPT)}
          require "json"
          ex = ApiExtractor.new
          ex.process_file(File.join(${JSON.stringify(dir)}, "collector.rb"), ${JSON.stringify(dir)})
          puts JSON.generate(normalize_class_info(ex.classes["Collector"])[:privateConstants])
        `;
        expect(JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }))).toEqual([
          "MISSING",
        ]);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    it("records a command-form `private def` as a private method", () => {
      const m = metaMethods(`
      module Assertions
        def assert_dom; end

        private def dom_assertions(selector); end

        def assert_not_dom; end
      end
    `);
      expect(m["Assertions"].map((x) => [x.name, x.visibility])).toEqual([
        ["assert_dom", "public"],
        ["dom_assertions", "private"],
        ["assert_not_dom", "public"],
      ]);
    });

    it("buckets a `class << self` define_method as a class method", () => {
      const m = metaMethods(`
      class Base
        class << self
          define_method(:configure) { nil }
        end

        private

        define_method(:normalize) { nil }
      end
    `);
      expect(m["Base.self"].map((x) => x.name)).toEqual(["configure"]);
      const normalize = m["Base"].find((x) => x.name === "normalize")!;
      expect(normalize.visibility).toBe("private");
    });

    it("keeps the literal def when a branch defines the same name both ways", () => {
      // rack utils.rb:183 — `define_method(:escape_html, …)` or `def escape_html`
      // off an `if defined?(…)`; the extractor walks both branches, only one is live.
      const m = metaMethods(`
      module Utils
        if defined?(ERB::Escape)
          define_method(:escape_html, ERB::Escape.instance_method(:html_escape))
        else
          def escape_html(string)
            CGI.escapeHTML(string.to_s)
          end
        end
      end
    `);
      expect(m["Utils"].map((x) => [x.name, x.notes])).toEqual([["escape_html", undefined]]);
    });

    it("skips a define_method whose name cannot be resolved to literals", () => {
      const m = metaMethods(`
      module Unresolvable
        SUFFIXES.each do |suffix|
          define_method "reader_#{suffix}" do
            nil
          end
        end

        [:a, :b].each do |member|
          define_method "#{member}_#{prefix}" do
            nil
          end
        end

        column_names.each do |name|
          define_method(name) { nil }
        end
      end
    `);
      expect(m["Unresolvable"] ?? []).toEqual([]);
      expect(m["Unresolvable.self"] ?? []).toEqual([]);
    });
  },
);

describe("Ruby extractor call-argument capture", { timeout: RUBY_SUBPROCESS_TIMEOUT_MS }, () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  interface CallSite {
    name: string;
    args: string[];
    flags: string[];
  }

  // Returns a map of "<fqn>#<method>" -> the ordered callArgs stream.
  function rubyCallArgs(fixtures: Record<string, string>): Record<string, CallSite[] | undefined> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "call-args-rb-"));
    try {
      for (const [rel, src] of Object.entries(fixtures)) {
        const p = path.join(dir, rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, src);
      }
      const rels = JSON.stringify(Object.keys(fixtures));
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        JSON.parse(${JSON.stringify(rels)}).each do |rel|
          ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)})
        end
        out = {}
        ex.classes.each do |fqn, info|
          (info[:instanceMethods] + info[:classMethods]).each do |m|
            out["#{fqn}##{m[:name]}"] = m[:callArgs]
          end
        end
        puts JSON.generate(out)
      `;
      const stdout = execFileSync("ruby", ["-e", driver], { encoding: "utf-8" });
      return JSON.parse(stdout);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  // The arguments of the one site named `name`, or undefined if there is none.
  function argsOf(sites: CallSite[] | undefined, name: string): string[] | undefined {
    return sites?.find((s) => s.name === name)?.args;
  }

  it("keeps a bare self-call receiver out of the argument list", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def instrument(name, payload = {})
            instrumenter.instrument(name, payload) { yield payload if block_given? }
          end
        end
      `,
    });
    const instrument = c["Foo#instrument"]?.find((s) => s.name === "instrument");
    expect(instrument?.args).toEqual(["id:name", "id:payload"]);
    expect(instrument?.flags).toContain("block");
    expect((instrument as { recv?: string } | undefined)?.recv).toBe("id:instrumenter");
  });

  it("emits a descriptor for every extractable argument form", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m(param)
            visit(param, @collector, count, 1, 2.5, "sql", true, false, nil, :dump, Nodes::Grouping)
          end
        end
      `,
    });
    expect(argsOf(c["Foo#m"], "visit")).toEqual([
      "id:param",
      "id:@collector",
      "id:count",
      "num:1",
      "num:2.5",
      "str:sql",
      "bool:true",
      "bool:false",
      "nil",
      "sym:dump",
      "const:Grouping",
    ]);
  });

  it("reads an unfrozen string literal receiver as the literal, and an argument as a buffer", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m(a)
            (+"").encode(a)
            visit(+"")
          end
        end
      `,
    });
    const encode = c["Foo#m"]!.find((site) => site.name === "encode");
    expect(encode).toEqual({ name: "encode", args: ["id:a"], flags: ["weak"], recv: "str:" });
    expect(argsOf(c["Foo#m"], "visit")).toEqual(["unary:+str:"]);
  });

  it("describes a frozen String literal as its literal", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m
            a("x".freeze)
            b("x".freeze())
            c("x#{y}".freeze)
            d(y.freeze)
            e(k: "x".freeze)
          end
        end
      `,
    });
    expect(argsOf(c["Foo#m"], "a")).toEqual(["str:x"]);
    expect(argsOf(c["Foo#m"], "b")).toEqual(["str:x"]);
    expect(argsOf(c["Foo#m"], "c")).toEqual(["str-interp"]);
    expect(argsOf(c["Foo#m"], "d")).toEqual(["call:freeze"]);
    expect(argsOf(c["Foo#m"], "e")).toEqual(["kwargs{k=str:x}"]);
  });

  it("records only the MRI arm of a RUBY_ENGINE == 'jruby' definition", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          if RUBY_ENGINE == 'jruby'
            def m(a)
              visit(1)
            end
            def jruby_only(a)
              visit(2)
            end
          else
            def m(a)
              visit(16)
            end
          end
        end
      `,
    });
    expect(argsOf(c["Foo#m"], "visit")).toEqual(["num:16"]);
    expect(c["Foo#jruby_only"]).toBeUndefined();
  });

  it("folds a negated numeric argument into its value", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m(a)
            visit(-1, -2.5, -Float::INFINITY, -a)
          end
        end
      `,
    });
    expect(argsOf(c["Foo#m"], "visit")).toEqual([
      "num:-1",
      "num:-2.5",
      "unary:-const:INFINITY",
      "unary:-id:a",
    ]);
  });

  it("flags a call whose receiver or definition the body guards", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def safe(a) = a&.visit(1)
          def asked(a)
            a.visit(1) if a.respond_to?(:visit)
          end
          def tested(a, b)
            a.visit(1) if a
            b.accept(1)
          end
          def conjoined(a, b)
            b.visit(1) if a && b
          end
          def negated(a)
            return if !a
            a.visit(1)
          end
          def empty(a)
            return if a.nil?
            a.visit(1)
          end
          def present(a)
            a.visit(1) if a.present?
          end
          def compared(a)
            a.visit(1) if a != nil
          end
          def equal(a, b)
            b.visit(1) if a == b
          end
          def later(a)
            a.visit(1)
            setup if a
          end
          def other(a, b)
            return unless a.size
            b.size.visit(1)
          end
          def bare
            setup
            super
          end
        end
      `,
    });
    const guarded = (name: string) =>
      c[name]!.filter((s) => s.flags.includes("guarded")).map((s) => s.name);
    expect(guarded("Foo#safe")).toEqual(["visit"]);
    expect(guarded("Foo#asked")).toContain("visit");
    expect(guarded("Foo#tested")).toEqual(["visit"]);
    for (const name of ["conjoined", "negated", "empty", "present", "compared"]) {
      expect(guarded(`Foo#${name}`), name).toContain("visit");
    }
    for (const name of ["other", "equal", "later"])
      expect(guarded(`Foo#${name}`), name).toEqual([]);
    expect(guarded("Foo#bare")).toEqual([]);
  });

  it("records each unary operator over its operand", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m(x)
            visit(!x, ~x, -x.size)
          end
        end
      `,
    });
    expect(argsOf(c["Foo#m"], "visit")!.map((d) => d.slice(0, 7))).toEqual([
      "unary:!",
      "unary:~",
      "unary:-",
    ]);
  });

  it("emits opaque descriptors the comparator has to skip", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m(a, b)
            visit([1], { "k" => 1 }, "id #{a}", a + b, -a, a ? b : nil)
          end
        end
      `,
    });
    expect(argsOf(c["Foo#m"], "visit")).toEqual([
      "array",
      "hash",
      "str-interp",
      "binop:+",
      "unary:-id:a",
      "ternary",
    ]);
  });

  it("flags a product of literals and refs with its factors", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def backoff(counter)
            sleep 0.1 * counter
            wait(counter * jitter(counter))
          end
        end
      `,
    });
    const flagsOf = (name: string) => c["Foo#backoff"]?.find((s) => s.name === name)?.flags;
    expect(argsOf(c["Foo#backoff"], "sleep")).toEqual(["binop:*"]);
    expect(flagsOf("sleep")).toContain("product=num:0.1*id:counter");
    expect(flagsOf("wait")?.some((flag) => flag.startsWith("product="))).toBe(false);
  });

  it("records keyword arguments as keys plus value descriptors", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m(object)
            assert_valid_value(object, action: :dump)
            build(scope: relation, on: "posts", limit: 1)
          end
        end
      `,
    });
    expect(argsOf(c["Foo#m"], "assert_valid_value")).toEqual([
      "id:object",
      "kwargs{action=sym:dump}",
    ]);
    expect(argsOf(c["Foo#m"], "build")).toEqual([
      "kwargs{scope=id:relation,on=str:posts,limit=num:1}",
    ]);
  });

  it("escapes a descriptor delimiter inside a string value", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m(list, collector)
            inject_join(list, collector, ", ")
            to_sentence(last_word_connector: ", or ", sep: "a=b{c}d")
          end
        end
      `,
    });
    expect(argsOf(c["Foo#m"], "inject_join")).toEqual(["id:list", "id:collector", "str:%2C "]);
    expect(argsOf(c["Foo#m"], "to_sentence")).toEqual([
      "kwargs{last_word_connector=str:%2C or ,sep=str:a%3Db%7Bc%7Dd}",
    ]);
  });

  it("carries a backslash-bearing string argument's opener for decoding", () => {
    const c = rubyCallArgs({
      "foo.rb": String.raw`
        class Foo
          def m
            a("\\")
            b("\\n")
            c('\n')
            d("\e[0m")
            e(%q(x\)y))
            f(:'a\nb')
            g(:"a\\nb")
            h(%s(a\nb))
          end
        end
      `,
    });
    expect(argsOf(c["Foo#m"], "a")).toEqual([String.raw`rstr::\\`]);
    expect(argsOf(c["Foo#m"], "b")).toEqual([String.raw`rstr::\\n`]);
    expect(argsOf(c["Foo#m"], "c")).toEqual([String.raw`rstr:':\n`]);
    expect(argsOf(c["Foo#m"], "d")).toEqual([String.raw`rstr::\e[0m`]);
    expect(argsOf(c["Foo#m"], "e")).toEqual([String.raw`rstr:%25q(:x\)y`]);
    expect(argsOf(c["Foo#m"], "f")).toEqual([String.raw`rsym:':a\nb`]);
    expect(argsOf(c["Foo#m"], "g")).toEqual([String.raw`rsym::a\\nb`]);
    expect(argsOf(c["Foo#m"], "h")).toEqual([String.raw`rsym:%25s(:a\nb`]);
  });

  it("recurses into a nested keyword hash", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m
            visit(a: { b: 1 }, c: { d: { e: :dump } })
          end
        end
      `,
    });
    expect(argsOf(c["Foo#m"], "visit")).toEqual([
      "kwargs{a=kwargs{b=num:1},c=kwargs{d=kwargs{e=sym:dump}}}",
    ]);
  });

  it("reads a braced hash with keyword-shaped keys as kwargs, and any other as opaque", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m(x)
            visit({ a: 1 })
            visit(:b => 2)
            visit({})
            visit({ "c" => 3 })
            visit({ x => 4 })
          end
        end
      `,
    });
    const sites = (c["Foo#m"] ?? []).filter((s) => s.name === "visit");
    expect(sites.map((s) => s.args)).toEqual([
      ["kwargs{a=num:1}"],
      ["kwargs{b=num:2}"],
      ["hash"],
      ["hash"],
      ["hash"],
    ]);
  });

  it("records a nested call by name and Foo.new as a constructor", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m(o)
            visit(o.relation, Nodes::Grouping.new(o))
          end
        end
      `,
    });
    expect(argsOf(c["Foo#m"], "visit")).toEqual(["call:relation", "call:constructor"]);
  });

  it("reads lambda and proc blocks as the opaque literal `->` is", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m(o)
            visit(->(x) { x }, lambda { |x| x }, lambda do |x| x end, proc { 1 }, o.lambda { 1 })
          end
        end
      `,
    });
    expect(argsOf(c["Foo#m"], "visit")).toEqual(["?", "?", "?", "?", "call:lambda"]);
  });

  it("flags splat, double-splat, block-pass and block sites", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m(args, opts, xs)
            build(*args)
            build(**opts)
            xs.map(&:to_s)
            xs.each { |x| save(x) }
          end
        end
      `,
    });
    const sites = c["Foo#m"] ?? [];
    expect(sites.find((s) => s.name === "build")).toEqual({
      name: "build",
      args: ["*splat"],
      flags: ["splat"],
    });
    expect(sites.filter((s) => s.name === "build")[1]).toEqual({
      name: "build",
      args: ["kwargs{**splat}"],
      flags: ["splat"],
    });
    // `xs` is a local, so both sites are also weak-receiver ones.
    expect(sites.find((s) => s.name === "map")?.flags).toEqual([
      "weak",
      "blockpass",
      "blockarg=sym:to_s",
    ]);
    expect(sites.find((s) => s.name === "each")?.flags).toEqual(["block", "weak"]);
    expect(argsOf(sites, "save")).toEqual(["id:x"]);
  });

  it("flags a site whose receiver is inert as weak, per site", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m(node_class, o)
            node_class.new o.ast
            Nodes::Union.new o.ast
          end
        end
      `,
    });
    const sites = c["Foo#m"] ?? [];
    // Ruby resolves the same NAME two ways here: `new` on a local is inert, on
    // a constant it is a genuine call to a ported collaborator. The per-method
    // weak-NAME set cannot tell them apart; the per-site flag can.
    expect(sites.filter((s) => s.name === "new").map((s) => s.flags)).toEqual([["weak"], []]);
    expect(sites.filter((s) => s.name === "ast").every((s) => s.flags.includes("weak"))).toBe(true);
  });

  it("flags a Module metaprogramming site inside a module_eval block as weak", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m(target_module, method_name)
            target_module.module_eval do
              define_method(method_name) { warn(method_name) }
            end
            define_method(method_name)
          end
        end
      `,
    });
    const sites = c["Foo#m"] ?? [];
    // Inside the block `self` is the module, so that `define_method` is Ruby
    // metaprogramming; the same name outside it, and the ported `warn`, are not.
    expect(sites.filter((s) => s.name === "define_method").map((s) => s.flags)).toEqual([
      ["block", "weak"],
      [],
    ]);
    expect(sites.find((s) => s.name === "warn")?.flags).toEqual([]);
  });

  it("records bare super as a zsuper site and super(args) with its arguments", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m(a)
            super(a)
          end

          def n
            super
          end

          def o
            super do
              reset
            end
          end
        end
      `,
    });
    expect(argsOf(c["Foo#m"], "super")).toEqual(["id:a"]);
    expect(c["Foo#n"]).toEqual([{ name: "super", args: [], flags: ["zsuper"] }]);
    expect(c["Foo#o"]).toEqual([
      { name: "super", args: [], flags: ["block", "zsuper"] },
      { name: "reset", args: [], flags: [] },
    ]);
  });

  it("records each syntactic call site exactly once, receiver first", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m
            foo(bar(1))
          end

          def n(x)
            o.visit x, collector
          end
        end
      `,
    });
    expect(c["Foo#m"]).toEqual([
      { name: "foo", args: ["call:bar"], flags: [] },
      { name: "bar", args: ["num:1"], flags: [] },
    ]);
    expect((c["Foo#n"] ?? []).map((s) => s.name)).toEqual(["o", "visit", "collector"]);
    expect(argsOf(c["Foo#n"], "visit")).toEqual(["id:x", "id:collector"]);
  });

  it("keeps a zero-argument call site in the stream", () => {
    const c = rubyCallArgs({
      "foo.rb": `
        class Foo
          def m
            reset
            reset
          end
        end
      `,
    });
    expect(c["Foo#m"]).toEqual([
      { name: "reset", args: [], flags: [] },
      { name: "reset", args: [], flags: [] },
    ]);
  });
});

describe("Ruby extractor attr_reader flag", { timeout: RUBY_SUBPROCESS_TIMEOUT_MS }, () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  type AttrMethod = { name: string; reader?: boolean };

  // Returns "<fqn>" -> instance methods, so a test can assert which entries the
  // extractor generated from an `attr_*` declaration.
  function attrMethods(src: string): Record<string, AttrMethod[]> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "attr-rb-"));
    try {
      fs.writeFileSync(path.join(dir, "attr.rb"), src);
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "attr.rb"), ${JSON.stringify(dir)})
        out = {}
        ex.classes.each { |fqn, info| out[fqn] = info[:instanceMethods] }
        puts JSON.generate(out)
      `;
      return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("records the reader and writer each attr_internal macro defines", () => {
    const m = attrMethods(`
      class Metal
        attr_internal :view_runtime
        attr_internal_reader :response
        attr_internal_writer(:action_has_layout)
        attr_internal_accessor :formats
      end
    `);
    expect(m["Metal"].map((x) => x.name)).toEqual([
      "view_runtime",
      "view_runtime=",
      "response",
      "action_has_layout=",
      "formats",
      "formats=",
    ]);
  });

  // The flag is what tells compare.ts's checkCallArgs that `if foreign_key`
  // (schema_definitions.rb:241) is a FIELD read in the port, so it must not be
  // paired against the body's real `table.foreign_key(...)` call at :242.
  it("flags attr_reader and attr_accessor readers, not the writer or a def", () => {
    const m = attrMethods(`
      class ReferenceDefinition
        attr_accessor :name
        attr_reader(:foreign_key)

        def add_to(table)
          table.foreign_key(foreign_table_name) if foreign_key
        end
      end
    `);
    const byName = new Map(m["ReferenceDefinition"].map((x) => [x.name, x]));
    expect(byName.get("foreign_key")?.reader).toBe(true);
    expect(byName.get("name")?.reader).toBe(true);
    expect(byName.get("name=")?.reader).toBeUndefined();
    expect(byName.get("add_to")?.reader).toBeUndefined();
  });
});

describe(
  "Ruby extractor attr_reader read suppression",
  { timeout: RUBY_SUBPROCESS_TIMEOUT_MS },
  () => {
    const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

    // Returns a map of "<fqn>#<method>" -> [callArgs site names, calls].
    function rubyStreams(
      fixtures: Record<string, string>,
    ): Record<string, { sites: string[]; calls: string[] }> {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "attr-rb-"));
      try {
        for (const [rel, src] of Object.entries(fixtures)) {
          const p = path.join(dir, rel);
          fs.mkdirSync(path.dirname(p), { recursive: true });
          fs.writeFileSync(p, src);
        }
        const rels = JSON.stringify(Object.keys(fixtures));
        const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        JSON.parse(${JSON.stringify(rels)}).each do |rel|
          ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)})
        end
        out = {}
        ex.classes.each do |fqn, info|
          (info[:instanceMethods] + info[:classMethods]).each do |m|
            out["#{fqn}##{m[:name]}"] = {
              sites: (m[:callArgs] || []).map { |s| s[:name] },
              calls: m[:calls] || [],
            }
          end
        end
        puts JSON.generate(out)
      `;
        const stdout = execFileSync("ruby", ["-e", driver], { encoding: "utf-8" });
        return JSON.parse(stdout);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    it("drops a bare read of an attr_reader, which the port spells as a getter", () => {
      const c = rubyStreams({
        "scope.rb": `
        class Scope
          private
            attr_reader :value_transformation

            def transform_value(value)
              value_transformation.call(value)
            end

            def transform_self(value)
              self.value_transformation.call(value)
            end
        end
      `,
      });
      // The reader read itself is gone, and the Proc invocation Ruby spells
      // `.call` on it lands under the reader's name — what `this.valueTransformation(value)`
      // records on the TS side.
      expect(c["Scope#transform_value"].sites).toEqual(["value_transformation"]);
      expect(c["Scope#transform_self"].sites).toEqual(["value_transformation"]);
      expect(c["Scope#transform_value"].calls).toEqual(["value_transformation"]);
    });

    it("keeps a site that passes arguments to an attr_reader name", () => {
      const c = rubyStreams({
        "branch.rb": `
        class Branch
          attr_reader :association

          def preloaders_for_reflection(record)
            record.class._reflect_on_association(association)
            record.association(association)
          end
        end
      `,
      });
      expect(c["Branch#preloaders_for_reflection"].sites).toEqual([
        "class",
        "_reflect_on_association",
        "association",
      ]);
    });

    it("keeps a bare call whose name is an attr_reader on a NESTED class only", () => {
      const c = rubyStreams({
        "outer.rb": `
        class Outer
          def read
            association
          end

          class Inner
            attr_reader :association
          end
        end
      `,
      });
      expect(c["Outer#read"].sites).toEqual(["association"]);
    });
  },
);

// RFC 0126: a Ruby Hash KEY is a Ruby-side name that no declaration carries, so
// the extractor pools it per FILE (`file_hash_keys`) for extra-surface to allow.
describe("Ruby extractor Hash-key name pool", { timeout: RUBY_SUBPROCESS_TIMEOUT_MS }, () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  function rubyHashKeys(fixtures: Record<string, string>): Record<string, string[]> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hashkeys-rb-"));
    try {
      for (const [rel, src] of Object.entries(fixtures)) {
        const p = path.join(dir, rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, src);
      }
      const rels = JSON.stringify(Object.keys(fixtures));
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        JSON.parse(${JSON.stringify(rels)}).each do |rel|
          ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)})
        end
        puts JSON.generate(ex.file_hash_keys.transform_values { |ks| ks.to_a.sort })
      `;
      return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("records the literal keys of a Hash constant in either key spelling", () => {
    const keys = rubyHashKeys({
      "xml_mini.rb": `
        module XmlMini
          PARSING = {
            "symbol"       => Proc.new { |symbol| symbol.to_s.to_sym },
            "base64Binary" => Proc.new { |bin| Base64.decode64(bin) },
            skip_types:       true
          }.freeze
        end
      `,
    });
    expect(keys["xml_mini.rb"]).toEqual(["base64Binary", "skip_types", "symbol"]);
  });

  it("skips a computed key and keeps its literal siblings", () => {
    const keys = rubyHashKeys({
      "computed.rb": `
        module Computed
          TABLE = { "literal" => 1, key_for(x) => 2 }
        end
      `,
    });
    expect(keys["computed.rb"]).toEqual(["literal"]);
  });

  it("records a Symbol key read off an options param or an @options ivar", () => {
    const keys = rubyHashKeys({
      "reader.rb": `
        class Reader
          def to_tag(key, value, options)
            options[:skip_instruct]
          end

          def encode
            @options.fetch(:escape_html_entities, true)
          end
        end
      `,
    });
    expect(keys["reader.rb"]).toEqual(["escape_html_entities", "skip_instruct"]);
  });

  it("records nothing for a file with no Hash constant and no options read", () => {
    const keys = rubyHashKeys({
      "plain.rb": `
        class Plain
          def call(x)
            x.to_s
          end
        end
      `,
    });
    expect(keys["plain.rb"]).toBeUndefined();
  });
});

describe("Ruby extractor call receiver kinds", { timeout: RUBY_SUBPROCESS_TIMEOUT_MS }, () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  // Returns a map of "<fqn>#<method>" -> callReceivers.
  function rubyCallReceivers(
    fixtures: Record<string, string>,
    field = "callReceivers",
  ): Record<string, Record<string, string[]> | undefined> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recv-rb-"));
    try {
      for (const [rel, src] of Object.entries(fixtures)) {
        const p = path.join(dir, rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, src);
      }
      const rels = JSON.stringify(Object.keys(fixtures));
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        JSON.parse(${JSON.stringify(rels)}).each do |rel|
          ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)})
        end
        out = {}
        ex.classes.each do |fqn, info|
          (info[:instanceMethods] + info[:classMethods]).each do |m|
            out["#{fqn}##{m[:name]}"] = m[:${field}]
          end
        end
        puts JSON.generate(out)
      `;
      const stdout = execFileSync("ruby", ["-e", driver], { encoding: "utf-8" });
      return JSON.parse(stdout);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("names a literal receiver for its class", () => {
    const c = rubyCallReceivers({
      "lib/active_support/core.rb": `
        class Core
          def call
            { a: 1 }.merge(b: 2)
            :sym.to_s
            "ab".succ
            [1].first
            other.to_s
          end
        end
      `,
    });
    expect(c["Core#call"]).toEqual({
      merge: ["hash"],
      to_s: ["expr", "symbol"],
      succ: ["string"],
      first: ["array"],
    });
  });

  it("names a Hash#fetch receiver on its two-argument arm only", () => {
    const names = rubyCallReceivers(
      {
        "lib/active_support/core.rb": `
        class Core
          def defaulted(options)
            options.fetch(:a, nil)
          end

          def raising(options)
            options.fetch(:a)
          end

          def blocked(options)
            options.fetch(:a) { 1 }
          end
        end
      `,
      },
      "callReceiverNames",
    );
    expect(names["Core#defaulted"]).toEqual({ fetch: ["options"] });
    expect(names["Core#raising"]).toEqual({ fetch: ["?"] });
    expect(names["Core#blocked"]).toEqual({ fetch: ["?"] });
  });

  it("records a site on an arm no native form ports as formless", () => {
    const c = rubyCallReceivers({
      "lib/active_support/core.rb": `
        class Core
          def ported
            [1].uniq
            [3].count { |x| x }
            1.5.round
            "a\\n".chomp("\\n")
          end

          def formless
            [1].uniq { |x| x }
            [3].count
            1.5.round(1)
            2.5.round(0)
            "a".chomp
          end
        end
      `,
    });
    expect(c["Core#ported"]).toEqual({
      uniq: ["array"],
      count: ["array"],
      round: ["numeric"],
      chomp: ["string"],
    });
    expect(c["Core#formless"]).toEqual({
      uniq: ["formless"],
      count: ["formless"],
      round: ["formless"],
      chomp: ["formless"],
    });
  });

  it("names HashWithIndifferentAccess.new with at most one argument an hwia-new", () => {
    const c = rubyCallReceivers({
      "lib/active_support/core.rb": `
        class Core
          def bare
            ActiveSupport::HashWithIndifferentAccess.new
          end

          def wrapped(h)
            HashWithIndifferentAccess.new(h)
          end

          def blocked
            HashWithIndifferentAccess.new { |h, k| h[k] = 1 }
          end
        end
      `,
    });
    expect(c["Core#bare"]).toEqual({ new: ["hwia-new"] });
    expect(c["Core#wrapped"]).toEqual({ new: ["hwia-new"] });
    expect(c["Core#blocked"]).toEqual({ new: ["const"] });
  });

  it("names a merge receiver through super, a chained merge, (x || {}) and Hash[pairs]", () => {
    const names = rubyCallReceivers(
      {
        "lib/active_support/core.rb": `
          class Core
            def sup
              super.merge(a: 1)
            end

            def chained
              as_options(x).merge(conditional_options).merge(slice)
            end

            def ored(options)
              (options || {}).merge(all_queries: true)
            end

            def pairs(list)
              Hash[list].merge(@defaults)
            end
          end
        `,
      },
      "callReceiverNames",
    );
    expect(names["Core#sup"]).toEqual({ merge: ["super"] });
    expect(names["Core#chained"]).toEqual({ merge: ["as_options"] });
    expect(names["Core#ored"]).toEqual({ merge: ["options"] });
    expect(names["Core#pairs"]).toEqual({ merge: ["from_entries"] });
  });

  it("names an argument-less Hash.new / Array.new / String.new a literal and String.new(x) a conversion", () => {
    const c = rubyCallReceivers({
      "lib/active_support/core.rb": `
        class Core
          def literal
            Hash.new.tap { |attrs| attrs }
            Array.new()
          end

          def concurrent
            Concurrent::Array.new
          end

          def concurrent_map
            Concurrent::Map.new
          end

          def concurrent_sized(x)
            Concurrent::Array.new(x)
          end

          def defaulted
            Hash.new(0)
          end

          def blocked
            Hash.new { |h, k| h[k] = [] }
          end

          def other
            Foo.new
          end

          def conversion(order)
            String.new(order)
          end

          def empty_string
            String.new
          end

          def top_level(order)
            ::String.new(order)
          end
        end
      `,
    });
    expect(c["Core#literal"]).toEqual({ tap: ["expr"] });
    expect(c["Core#concurrent"]).toBeNull();
    expect(c["Core#concurrent_map"]).toEqual({ new: ["const"] });
    expect(c["Core#concurrent_sized"]).toEqual({ new: ["const"] });
    expect(c["Core#defaulted"]).toEqual({ new: ["const"] });
    expect(c["Core#blocked"]).toEqual({ new: ["const"] });
    expect(c["Core#other"]).toEqual({ new: ["const"] });
    expect(c["Core#conversion"]).toEqual({ new: ["string-new"] });
    expect(c["Core#empty_string"]).toBeNull();
    expect(c["Core#top_level"]).toEqual({ new: ["string-new"] });
  });

  it("proves a Hash local from a hash-literal default, a `**` param and an assignment", () => {
    const c = rubyCallReceivers({
      "lib/active_support/options.rb": `
        class Options
          def call(options = {}, **opts)
            attrs = { a: 1 }
            options.fetch(:x)
            opts.fetch(:y)
            attrs.fetch(:z)
          end
        end
      `,
    });
    expect(c["Options#call"]).toEqual({ fetch: ["hash"] });
  });

  it("leaves a reassigned local unproven, so it reads as a plain local", () => {
    const c = rubyCallReceivers({
      "lib/active_support/reassigned.rb": `
        class Reassigned
          def call(options = {})
            options = compute
            options.fetch(:x)
          end
        end
      `,
    });
    expect(c["Reassigned#call"]).toEqual({ fetch: ["local"] });
  });

  it("proves a Hash ivar only when every assignment in the file is a plain Hash-literal or to_hash assignment", () => {
    const c = rubyCallReceivers({
      "lib/active_record/row.rb": `
        class Row
          def initialize(fixture)
            @row = fixture.to_hash
            @seen = fixture.to_hash
            @items = compute
            @cache ||= {}
            @cascade_for = {}
          end

          def call(name)
            @cascade_for.key?(name)
            @cache.fetch(name)
            @row.delete(name)
            @seen.include?(name)
            @items.include?(name)
          end

          def reset
            @seen = []
          end
        end
      `,
    });
    expect(c["Row#call"]).toEqual({
      "key?": ["hash"],
      fetch: ["ivar"],
      delete: ["hash"],
      "include?": ["ivar"],
    });
  });

  it("proves a class-level Hash ivar from the class body for a def self. reader, apart from the instance ivar", () => {
    const c = rubyCallReceivers({
      "lib/mail/encodings.rb": `
        class Encodings
          @transfer_encodings = {}
          @mixed = {}

          def Encodings.defined?(name)
            @transfer_encodings.include?(name)
            @mixed.include?(name)
          end

          def self.reset
            @mixed = compute
          end

          def call(name)
            @transfer_encodings.include?(name)
          end
        end
      `,
    });
    expect(c["Encodings#defined?"]).toEqual({ "include?": ["hash", "ivar"] });
    expect(c["Encodings#call"]).toEqual({ "include?": ["ivar"] });
  });

  it("proves an Array ivar only when every assignment in the class is an Array literal", () => {
    const c = rubyCallReceivers({
      "lib/active_record/stack.rb": `
        class Stack
          def initialize
            @stack = []
            @queue = Array(seed)
            @records = []
            @target = []
            @pair, @other = [], []
          end

          def call
            @stack.last
            @queue.size
            @records.first
            @target.first
            @pair.size
          end

          def load(relation)
            @records = relation
            @target ||= []
          end
        end
      `,
    });
    expect(c["Stack#call"]).toEqual({
      last: ["array"],
      size: ["array", "ivar"],
      first: ["ivar"],
    });
  });

  it("leaves an Array-literal ivar unproven when anything outside the class's own instance bodies may write it", () => {
    const c = rubyCallReceivers({
      "lib/active_record/writers.rb": `
        class Writers
          attr_writer :written
          attr_accessor :accessed

          def initialize
            @written = []
            @accessed = []
            @singleton = []
            @class_level = []
            @set = []
            @plain = []
          end

          def self.reset
            @class_level = []
          end

          class << self
            def build
              @singleton = []
            end
          end

          def call
            @written.size
            @accessed.size
            @singleton.size
            @class_level.size
            @set.size
            @plain.last
          end

          def restore(value)
            instance_variable_set(:@set, value)
          end
        end

        class SelfWriter
          def initialize
            @stack = []
          end

          def call(name, value)
            @stack.last
            self.instance_variable_set :@stack, value
          end
        end

        class ClassLevel
          @registry = []

          def call
            @registry.last
          end
        end

        class Parent
          def initialize
            @items = []
          end

          def call
            @items.last
          end
        end

        class Child < Parent
          def reload(relation)
            @items = relation
          end
        end

      `,
      "lib/active_record/dynamic_writer.rb": `
        class DynamicWriter
          def initialize
            @stack = []
          end

          def call(name, value)
            @stack.last
            instance_variable_set(name, value)
          end
        end
      `,
      "lib/active_record/dynamic_child.rb": `
        class DynamicParent
          def initialize
            @stack = []
          end

          def call
            @stack.last
          end
        end

        class DynamicChild < DynamicParent
          def restore(name, value)
            instance_variable_set(name, value)
          end
        end
      `,
    });
    expect(c["Writers#call"]).toEqual({ size: ["ivar"], last: ["array"] });
    expect(c["DynamicWriter#call"]).toEqual({ last: ["ivar"] });
    expect(c["SelfWriter#call"]).toEqual({ last: ["ivar"] });
    expect(c["ClassLevel#call"]).toEqual({ last: ["ivar"] });
    expect(c["Parent#call"]).toEqual({ last: ["ivar"] });
    expect(c["DynamicParent#call"]).toEqual({ last: ["ivar"] });
  });

  it("names the receiver each non-Array size or length site ends in", () => {
    const c = rubyCallReceivers(
      {
        "lib/active_record/named.rb": `
          class Named
            def call(cursor, c, result, ids)
              Array(cursor).size
              cursor.size
              c.select_rows(sql).size
              result.columns.length
              Array.wrap(ids).size
              predicates.size
              (a || b).size
            end
          end
        `,
      },
      "callReceiverNames",
    );
    expect(c["Named#call"]).toEqual({
      size: ["a|b", "cursor", "predicates", "select_rows", "wrap"],
      length: ["columns"],
    });
  });

  it("names the receiver of each Hash call a native form ports", () => {
    const fixture = {
      "lib/active_record/hashes.rb": `
        class Hashes
          def call(options, other)
            options.key?(:a)
            @options.has_key?(:a)
            options[:html].include?(:a)
            { a: 1 }.member?(:a)
            options.delete(:a)
            options[:html].delete(:b)
            @options.merge!(other)
            options.update(other)
            DEFAULTS.merge(options)
            merge(other)
            @options.each_pair { |k, v| k }
            options.fetch(:a, 1)
          end

          def blocks(options, other)
            options.delete(:a) { 1 }
            options.merge(other) { |_k, a, _b| a }
            options.merge!(other) do |_k, a, _b| a end
            options.update(other) { |_k, a, _b| a }
          end

          def passed(options, other, &block)
            options.merge(other, &block)
            options.delete(:a, &block)
            options.update(other)
          end

          def used(options)
            value = options.delete(:a)
            use(options.delete(:b))
            options.delete(:c)
          end

          def void(options)
            options.delete(:a)
            options.delete :b
            options
          end

          def modified(options, flag)
            options.delete(:a) if flag
            options.delete(:b) unless flag rescue nil
            for key in keys
              options.delete(key)
              key
            end
            options
          end

          def modified_last(options, flag)
            options.delete(:a) if flag
          end

          def branched(args, flag)
            if args.last.is_a?(Hash)
              args.last.delete(:a)
            elsif flag
              args.first.delete(:b)
            end
            super
          end

          def branched_last(options)
            if options
              options.delete(:a)
            end
          end

          def class_variable(name)
            @@responses.key?(name)
          end

          def iterated(options, names)
            names.each do |name|
              options.delete(name)
            end
            names.each_pair { |key, value|
              if value
                options[key] = value
              else
                options.delete(key)
              end
            }
          end

          def iterated_modifier(options, names, flag)
            names.each { |name| options.delete(name) if flag }
          end

          def iterated_case(options, names)
            names.each do |name|
              case name
              when :a then options.delete(:a)
              else
                begin
                  options.delete(name)
                end
              end
            end
          end

          def mapped(options, names)
            names.map { |name| options.delete(name) }
          end

          def each(options)
            each { |name| options.delete(name) }
          end

          def memoized(option, result)
            (@assigns[option.human_name] ||= {}).merge!(result)
            (@assigns[option.human_name] &&= {}).merge!(result)
          end
        end
      `,
    };
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#blocks"]).toEqual({
      delete: ["?"],
      merge: ["?"],
      "merge!": ["?"],
      update: ["?"],
    });
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#passed"]).toEqual({
      delete: ["?"],
      merge: ["?"],
      update: ["options"],
    });
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#used"]).toEqual({
      delete: ["?", "tail:options"],
    });
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#void"]).toEqual({
      delete: ["options"],
    });
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#modified"]).toEqual({
      delete: ["options"],
    });
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#modified_last"]).toEqual({
      delete: ["tail:options"],
    });
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#branched"]).toEqual({
      delete: ["first", "last"],
    });
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#branched_last"]).toEqual({
      delete: ["tail:options"],
    });
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#memoized"]).toEqual({
      "merge!": ["?", "@assigns"],
    });
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#class_variable"]).toEqual({
      "key?": ["@@responses"],
    });
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#iterated"]).toEqual({
      delete: ["options"],
      each_pair: ["names"],
    });
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#iterated_modifier"]).toEqual({
      delete: ["options"],
    });
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#iterated_case"]).toEqual({
      delete: ["options"],
    });
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#mapped"]).toEqual({
      delete: ["?"],
    });
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#each"]).toEqual({
      delete: ["?"],
    });
    expect(rubyCallReceivers(fixture, "callReceiverNames")["Hashes#call"]).toEqual({
      "key?": ["options"],
      "has_key?": ["@options"],
      "include?": ["html"],
      "member?": ["?"],
      delete: ["html", "options"],
      "merge!": ["@options"],
      update: ["options"],
      merge: ["DEFAULTS"],
      each_pair: ["@options"],
      fetch: ["options"],
    });
    expect(rubyCallReceivers(fixture)["Hashes#call"]).toMatchObject({
      "member?": ["hash"],
      merge: ["const", "self"],
      each_pair: ["ivar"],
    });
  });

  it("records Hash#[] and Hash#[]= as no call, a ref:get token and an opaque argument", () => {
    const fixture = {
      "lib/active_record/arefs.rb": `
        class Arefs
          def call(h, k, v)
            use(h[k])
            h[k] = v
          end
        end
      `,
    };
    expect(rubyCallReceivers(fixture, "calls")["Arefs#call"]).toEqual(["use"]);
    expect(rubyCallReceivers(fixture, "skeleton")["Arefs#call"]).toEqual(["ref:use", "ref:get"]);
    expect(
      (rubyCallReceivers(fixture, "callArgs")["Arefs#call"] as unknown as { args: string[] }[])[0]
        .args,
    ).toEqual(["?"]);
  });

  it("names a Proc#call receiver that is a constant path, an || of names or a Symbol-keyed read", () => {
    const c = rubyCallReceivers(
      {
        "lib/active_record/procs.rb": `
          class Procs
            def path
              ActiveRecord::ConnectionHandling::DEFAULT_ENV.call.to_s
            end

            def top
              ::DEFAULT_ENV.call
            end

            def either(callable = nil, &block)
              (callable || block).call Params.new
            end

            def keyed(options)
              options[:on_skip].call(scope)
            end

            def unnamed(options, key)
              options[key].call(scope)
              (callable || [1]).call
              (callable && block).call
            end
          end
        `,
      },
      "callReceiverNames",
    );
    expect(c["Procs#path"]).toEqual({ call: ["DEFAULT_ENV"] });
    expect(c["Procs#top"]).toEqual({ call: ["DEFAULT_ENV"] });
    expect(c["Procs#either"]).toEqual({ call: ["callable|block"] });
    expect(c["Procs#keyed"]).toEqual({ call: ["on_skip"] });
    expect(c["Procs#unnamed"]).toEqual({ call: ["?"] });
  });

  it("proves a Kernel#Array call receiver an Array", () => {
    const c = rubyCallReceivers({
      "lib/active_record/batches.rb": `
        class Batches
          def call(start, cursor)
            Array(start).size
            Array(cursor).last
            cursor.Array(start).first
          end
        end
      `,
    });
    expect(c["Batches#call"]).toEqual({ size: ["array"], last: ["array"], first: ["expr"] });
  });

  it("proves a Hash ivar only within the class that assigns it", () => {
    const c = rubyCallReceivers({
      "lib/active_record/two.rb": `
        class Seeded
          def initialize
            @row = fixture.to_hash
          end
        end

        class Unseeded
          def call(name)
            @row.delete(name)
          end
        end
      `,
    });
    expect(c["Unseeded#call"]).toEqual({ delete: ["ivar"] });
  });

  it("records self beside the other kinds when a name is called both ways", () => {
    const c = rubyCallReceivers({
      "lib/active_support/both.rb": `
        class Both
          def call(options = {})
            options.fetch(:x)
            fetch(:y)
          end
        end
      `,
    });
    expect(c["Both#call"]).toEqual({ fetch: ["hash", "self"] });
  });

  it("proves a Hash constant this file assigns a hash literal", () => {
    const c = rubyCallReceivers({
      "lib/rack/mime.rb": `
        class Mime
          MIME_TYPES = { "a" => "b" }
          NAMES = ["x"].freeze
          def mime_type(ext)
            MIME_TYPES.fetch(ext)
          end

          def name_at(i)
            NAMES.fetch(i)
            ELSEWHERE.fetch(i)
          end
        end
      `,
    });
    expect(c["Mime#mime_type"]).toEqual({ fetch: ["hash"] });
    expect(c["Mime#name_at"]).toEqual({ fetch: ["const"] });
  });

  it("leaves a bare method call receiver an expression, not a local", () => {
    const c = rubyCallReceivers({
      "lib/active_support/vcall.rb": `
        class Vcall
          def call
            response.fetch(:x)
          end
        end
      `,
    });
    expect(c["Vcall#call"]).toEqual({ fetch: ["expr"] });
  });

  it("records nothing for a body whose every call is unqualified", () => {
    const c = rubyCallReceivers({
      "lib/active_support/plain.rb": `
        class Plain
          def call
            helper
            self.helper
          end
        end
      `,
    });
    expect(c["Plain#call"]).toBeNull();
  });

  it("proves the implicit self of a core_ext file that reopens Hash", () => {
    const c = rubyCallReceivers({
      "lib/active_support/core_ext/hash/keys.rb": `
        class Hash
          def call(options = {})
            options.fetch(:x)
            fetch(:y)
            self.fetch(:z)
          end
        end
      `,
      "lib/active_support/core_ext/string/access.rb": `
        class String
          def call(options = {})
            options.fetch(:x)
            fetch(:y)
          end
        end
      `,
    });
    expect(c["Hash#call"]).toEqual({ fetch: ["hash"] });
    expect(c["String#call"]).toEqual({ fetch: ["hash", "self"] });
  });

  it("proves a Hash local from a keyword parameter defaulting to a hash literal", () => {
    const c = rubyCallReceivers({
      "lib/active_support/kwargs.rb": `
        class Kwargs
          def call(b: {})
            b.fetch(:x)
          end
        end
      `,
    });
    expect(c["Kwargs#call"]).toEqual({ fetch: ["hash"] });
  });

  it("proves array from a chain rooted in String#split (attribute_assignment.rb:64's shape)", () => {
    const c = rubyCallReceivers({
      "lib/active_record/chain_split.rb": `
        class ChainSplit
          def call(multiparameter_name)
            multiparameter_name.split("(").first
          end
        end
      `,
    });
    expect(c["ChainSplit#call"]).toEqual({ split: ["local"], first: ["array"] });
  });

  it("proves array from a chain rooted in String#scan, one hop, not through the second .first (attribute_assignment.rb:79's shape)", () => {
    const c = rubyCallReceivers({
      "lib/active_record/chain_scan.rb": `
        class ChainScan
          def call(multiparameter_name)
            multiparameter_name.scan(/\\(([0-9]*).*\\)/).first.first
          end
        end
      `,
    });
    // The INNER .first is called on `multiparameter_name.scan(...)` — one hop
    // off `scan`, proven array. The OUTER .first is called on THAT .first
    // call — a chain rooted in "first", which proves nothing — so it reads expr.
    expect(c["ChainScan#call"]).toEqual({ scan: ["local"], first: ["array", "expr"] });
  });

  it("proves array from Hash#keys/#values chained off an already-proven Hash local, and not off an unproven one", () => {
    const c = rubyCallReceivers({
      "lib/active_record/chain_hash.rb": `
        class ChainHash
          def call(other = compute, shards: {})
            shards.keys.first
            shards.values.last
            other.keys.first
          end
        end
      `,
    });
    // .keys/.values are recorded by THEIR OWN receiver's kind (shards: hash,
    // other: an unproven local). .first/.last are recorded by chain_receiver_kind
    // resolving THEIR receiver (a keys/values call) — array when it's proven
    // one hop off a Hash, expr when the inner receiver (`other`) isn't proven.
    expect(c["ChainHash#call"]).toEqual({
      keys: ["hash", "local"],
      values: ["hash"],
      first: ["array", "expr"],
      last: ["array"],
    });
  });

  it("records an x.class chain as a class receiver", () => {
    const c = rubyCallReceivers({
      "lib/thor/parser/class_chain.rb": `
        class ClassChain
          def parse_hash(shift)
            self.class.split(shift)
            shift.split(":", 2)
          end
        end
      `,
    });
    expect(c["ClassChain#parse_hash"]).toEqual({ split: ["class", "local"] });
  });

  it("does not chase Hash#keys/#values through ANOTHER chain hop (one hop only)", () => {
    const c = rubyCallReceivers({
      "lib/active_record/chain_deep.rb": `
        class ChainDeep
          def call(shards: {})
            shards.keys.values.first
          end
        end
      `,
    });
    // .keys is called on `shards` directly — proven `hash` (kwarg default).
    // .values is called on `shards.keys` — one hop off THAT proven-hash local,
    // so it's proven `array`. .first is called on `shards.keys.values` — its
    // OWN receiver is a chain (`shards.keys`), not `shards` directly, so the
    // one-hop rule stops there and it reads `expr`.
    expect(c["ChainDeep#call"]).toEqual({ keys: ["hash"], values: ["array"], first: ["expr"] });
  });
});

describe("Ruby extractor Struct.new members", { timeout: RUBY_SUBPROCESS_TIMEOUT_MS }, () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  // Returns a map of "<fqn>" -> instance method names for the given source.
  function structMembers(src: string): Record<string, string[]> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "struct-rb-"));
    try {
      fs.writeFileSync(path.join(dir, "foo.rb"), src);
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "foo.rb"), ${JSON.stringify(dir)})
        out = {}
        ex.classes.each { |fqn, info| out[fqn] = info[:instanceMethods].map { |m| m[:name] } }
        puts JSON.generate(out)
      `;
      return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  // `AddColumnDefinition = Struct.new(:column)` (schema_definitions.rb:113) has
  // no block, so it took the plain-descent arm and contributed nothing — a
  // faithful TS port of its member scored as extra surface.
  it("records the members of a blockless CONST = Struct.new assignment", () => {
    const out = structMembers(`
      module Ns
        ForeignKeyDefinition = Struct.new(:from_table, :to_table, :options)
      end
    `);
    expect(out["Ns::ForeignKeyDefinition"]).toEqual([
      "from_table",
      "from_table=",
      "to_table",
      "to_table=",
      "options",
      "options=",
      "initialize",
    ]);
  });

  // `ContentTypeHeader = Struct.new :mime_type, :charset`
  // (actionpack/lib/action_dispatch/http/response.rb:434) is the paren-less
  // command form, which Ripper parses as `:command_call` rather than
  // `:method_add_arg` — it fell through to the plain-descent arm.
  it("records the members of a paren-less CONST = Struct.new command", () => {
    const out = structMembers(`
      module Ns
        ContentTypeHeader = Struct.new :mime_type, :charset
      end
    `);
    expect(out["Ns::ContentTypeHeader"]).toEqual([
      "mime_type",
      "mime_type=",
      "charset",
      "charset=",
      "initialize",
    ]);
  });

  it("keeps recording a Struct.new do ... end body's defs alongside its members", () => {
    const out = structMembers(`
      module Ns
        ForeignKeyDefinition = Struct.new(:from_table, :to_table, :options) do
          def name
            options[:name]
          end
        end
      end
    `);
    expect(out["Ns::ForeignKeyDefinition"]).toContain("options");
    expect(out["Ns::ForeignKeyDefinition"]).toContain("name");
  });
});

describe("Ruby extractor gem entry file", { timeout: RUBY_SUBPROCESS_TIMEOUT_MS }, () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  // `libPath` names a DIRECTORY (`activerecord/lib/arel`), so the gem's own
  // entry file (`activerecord/lib/arel.rb`) is outside the package glob.
  // Declared as `libEntryFile`, it is walked relative to its own directory so
  // it records as `arel.rb` — the path `packages/arel/lib/arel.ts` maps onto —
  // rather than the umbrella scan's `../arel.rb`, which matches no TS file.
  it("records a package entry file's methods against its own basename", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "entry-rb-"));
    try {
      fs.mkdirSync(path.join(root, "arel"), { recursive: true });
      fs.writeFileSync(
        path.join(root, "arel", "table.rb"),
        "module Arel\n  class Table; end\nend\n",
      );
      fs.writeFileSync(
        path.join(root, "arel.rb"),
        `
        module Arel
          def self.arel_node?(value); end
          def self.fetch_attribute(value, &block); end
        end
      `,
      );
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(root)}, "arel/table.rb"), ${JSON.stringify(path.join(root, "arel"))})
        entry = File.join(${JSON.stringify(root)}, "arel.rb")
        ex.process_file(entry, File.dirname(entry))
        out = {}
        ex.modules.each { |fqn, info| out[fqn] = info[:classMethods].map { |m| [m[:name], m[:file]] } }
        puts JSON.generate(out)
      `;
      const out = JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
      expect(out["Arel"]).toEqual([
        ["arel_node?", "arel.rb"],
        ["fetch_attribute", "arel.rb"],
      ]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("Ruby extractor Hash constant updates", { timeout: RUBY_SUBPROCESS_TIMEOUT_MS }, () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  // Returns the file's pooled Hash key names for the given source.
  function fileHashKeys(src: string): string[] {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hashkeys-rb-"));
    try {
      fs.writeFileSync(path.join(dir, "foo.rb"), src);
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "foo.rb"), ${JSON.stringify(dir)})
        puts JSON.generate(ex.file_hash_keys.values.flat_map(&:to_a).sort)
      `;
      return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  // `PARSING.update("double" => PARSING["float"], …)` (xml_mini.rb:90-93) gives
  // the constant two keys its assignment never mentions, so a faithful TS port
  // of `double` had no Ruby key to credit it against.
  it("records the keys a Hash constant gains through CONST.update", () => {
    const keys = fileHashKeys(`
      module XmlMini
        PARSING = { "float" => 1, "datetime" => 2 }
        PARSING.update(
          "double" => PARSING["float"],
          "dateTime" => PARSING["datetime"]
        )
      end
    `);
    expect(keys).toContain("double");
    expect(keys).toContain("dateTime");
  });

  it("records nothing for an update on a constant this file does not assign a Hash", () => {
    const keys = fileHashKeys(`
      module XmlMini
        NAMES = ["float"]
        NAMES.update("double" => 1)
        Elsewhere::PARSING.update("triple" => 1)
      end
    `);
    expect(keys).not.toContain("double");
    expect(keys).not.toContain("triple");
  });

  it("skips a computed key inside an update hash and keeps its literal siblings", () => {
    const keys = fileHashKeys(`
      module XmlMini
        PARSING = { "float" => 1 }
        PARSING.update(other_name => 1, "double" => 2)
      end
    `);
    expect(keys).toContain("double");
    expect(keys).not.toContain("other_name");
  });
});

describe(
  "Ruby extractor define_model_callbacks names",
  { timeout: RUBY_SUBPROCESS_TIMEOUT_MS },
  () => {
    const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

    // Returns "<fqn>" -> the class-method names the macro generated, so a case
    // can assert both what IS credited and what is not. A too-generous credit
    // silently disarms `parity:api:extra` for every `after*` name in the repo,
    // so the negative cases below matter as much as the positive ones.
    function callbackMethods(src: string): Record<string, string[]> {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dmc-rb-"));
      try {
        fs.writeFileSync(path.join(dir, "callbacks.rb"), src);
        const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "callbacks.rb"), ${JSON.stringify(dir)})
        out = {}
        (ex.classes.to_a + ex.modules.to_a).each do |fqn, info|
          names = info[:classMethods]
            .select { |m| m[:notes] == "define_model_callbacks" }
            .map { |m| m[:name] }
          out[fqn] = names unless names.empty?
        end
        puts JSON.generate(out)
      `;
        return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    // activemodel/lib/active_model/callbacks.rb:114 defaults `only:` to
    // [:before, :around, :after], so a bare call generates all three types.
    it("generates before/around/after per callback with no only: option", () => {
      const m = callbackMethods(`
      module Callbacks
        extend ActiveSupport::Concern

        included do
          define_model_callbacks :save, :create
        end
      end
    `);
      expect(m["Callbacks"]).toEqual([
        "before_save",
        "around_save",
        "after_save",
        "before_create",
        "around_create",
        "after_create",
      ]);
    });

    // `Array(options.delete(:only))` (callbacks.rb:117) takes a bare symbol as
    // well as an array — activerecord/lib/active_record/callbacks.rb:415 uses
    // the bare form, :416 the default.
    it("honors only: in both the bare-symbol and array spellings", () => {
      const m = callbackMethods(`
      module Callbacks
        define_model_callbacks :initialize, :find, only: :after
        define_model_callbacks(:touch, only: [:before, :after])
      end
    `);
      expect(m["Callbacks"]).toEqual([
        "after_initialize",
        "after_find",
        "before_touch",
        "after_touch",
      ]);
    });

    // The names come from the LEADING positional symbols, so an option value
    // that happens to be a symbol is never mistaken for a callback event.
    it("does not credit a symbol option value as a callback name", () => {
      const m = callbackMethods(`
      module Callbacks
        define_model_callbacks :save, scope: [:kind, :name], only: :after
      end
    `);
      expect(m["Callbacks"]).toEqual(["after_save"]);
    });

    // An `only:` the extractor cannot read literally credits NOTHING rather
    // than falling back to all three types — a guessed credit would allow
    // `before_*`/`around_*` ports the macro never generated.
    it("credits nothing when only: is not a literal symbol or symbol array", () => {
      const m = callbackMethods(`
      module Callbacks
        define_model_callbacks :save, only: CALLBACK_TYPES
      end
    `);
      expect(m["Callbacks"]).toBeUndefined();
    });

    // A type outside before/around/after is not something
    // `_define_<type>_model_callback` (callbacks.rb:129-152) can dispatch to.
    it("ignores an only: type the macro has no definer for", () => {
      const m = callbackMethods(`
      module Callbacks
        define_model_callbacks :save, only: [:after, :instead_of]
      end
    `);
      expect(m["Callbacks"]).toEqual(["after_save"]);
    });
  },
);

describe("Ruby extractor file-order independence", { timeout: RUBY_SUBPROCESS_TIMEOUT_MS }, () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  // Walks `fixtures` in the order given, then runs the deferred-loop pass,
  // and returns "<fqn>" -> { members, file, pending } for every recorded
  // module and class. `pending` is the count of loops still parked, so a
  // fixture can assert that an unresolvable loop leaves nothing behind.
  function rubyEntities(
    order: string[],
    fixtures: Record<string, string>,
  ): Record<string, { members: string[]; file: string }> & { __pending?: number } {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "order-rb-"));
    try {
      for (const [rel, src] of Object.entries(fixtures)) {
        const p = path.join(dir, rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, src);
      }
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        JSON.parse(${JSON.stringify(JSON.stringify(order))}).each do |rel|
          ex.process_file(File.join(${JSON.stringify(dir)}, rel), ${JSON.stringify(dir)})
        end
        ex.resolve_pending_const_loops!
        out = {}
        [ex.modules, ex.classes].each do |store|
          store.each do |fqn, info|
            out[fqn] = {
              members: (info[:instanceMethods] + info[:classMethods]).map { |m| m[:name] },
              file: info[:file],
            }
          end
        end
        out["__pending"] = ex.instance_variable_get(:@pending_const_loops).length
        puts JSON.generate(out)
      `;
      return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  // encryption/configurable.rb:16-18 loops over `Context::PROPERTIES`, which
  // encryption/context.rb:13 declares — and "configurable" sorts BEFORE
  // "context", so the single-pass walk sees an empty member list. The
  // generated readers must be credited whichever order the files arrive in.
  const CONTEXT = `
      module ActiveRecord
        module Encryption
          class Context
            PROPERTIES = %i[ key_provider cipher ]
          end
        end
      end
    `;
  const CONFIGURABLE = `
      module ActiveRecord
        module Encryption
          module Configurable
            extend ActiveSupport::Concern
            class_methods do
              Context::PROPERTIES.each do |name|
                delegate name, to: :context
              end
            end
          end
        end
      end
    `;

  it("credits a CONST.each delegate loop when the constant's file is walked first", () => {
    const out = rubyEntities(["context.rb", "configurable.rb"], {
      "context.rb": CONTEXT,
      "configurable.rb": CONFIGURABLE,
    });
    expect(out["ActiveRecord::Encryption::Configurable::ClassMethods"].members).toEqual([
      "key_provider",
      "cipher",
    ]);
  });

  it("credits a CONST.each delegate loop when the constant's file is walked last", () => {
    const out = rubyEntities(["configurable.rb", "context.rb"], {
      "context.rb": CONTEXT,
      "configurable.rb": CONFIGURABLE,
    });
    expect(out["ActiveRecord::Encryption::Configurable::ClassMethods"].members).toEqual([
      "key_provider",
      "cipher",
    ]);
  });

  // A loop over a constant no file declares must not be credited, and must
  // not leave a parked entry behind for a later pass to replay.
  it("credits nothing and parks nothing for a CONST.each over an unknown constant", () => {
    const out = rubyEntities(["configurable.rb"], { "configurable.rb": CONFIGURABLE });
    expect(out["ActiveRecord::Encryption::Configurable::ClassMethods"].members).toEqual([]);
    expect(out["__pending"]).toBe(0);
  });

  // An empty constant is resolvable but unrollable; same contract.
  it("credits nothing and parks nothing for a CONST.each over an empty constant", () => {
    const out = rubyEntities(["configurable.rb", "context.rb"], {
      "context.rb": CONTEXT.replace("%i[ key_provider cipher ]", "[]"),
      "configurable.rb": CONFIGURABLE,
    });
    expect(out["ActiveRecord::Encryption::Configurable::ClassMethods"].members).toEqual([]);
    expect(out["__pending"]).toBe(0);
  });

  it("files a class_methods block's defs on the concern's ClassMethods", () => {
    const out = rubyEntities(["expiration.rb"], {
      "expiration.rb": `
          module SolidCache
            class Entry
              module Expiration
                extend ActiveSupport::Concern
                class_methods do
                  def expire(count); end
                end
                def touch; end
              end
            end
          end
        `,
    });
    expect(out["SolidCache::Entry::Expiration::ClassMethods"].members).toEqual(["expire"]);
    expect(out["SolidCache::Entry::Expiration"].members).toEqual(["touch"]);
  });

  // encryption.rb:39 reopens `class Cipher` purely to hang a nested autoload
  // off it, and "encryption.rb" sorts before "encryption/cipher.rb". The
  // entity belongs to the file its first METHOD is defined in, so that a
  // faithfully-placed TS member is not scored as a `moved` extra.
  it("attributes a reopened class to the file its first method is defined in", () => {
    const out = rubyEntities(["encryption.rb", "encryption/cipher.rb"], {
      "encryption.rb": `
          module ActiveRecord
            module Encryption
              class Cipher
                extend ActiveSupport::Autoload
                eager_autoload do
                  autoload :Aes256Gcm
                end
              end
            end
          end
        `,
      "encryption/cipher.rb": `
          module ActiveRecord
            module Encryption
              class Cipher
                def encrypt(clean_text, key:, deterministic: false)
                end
              end
            end
          end
        `,
    });
    expect(out["ActiveRecord::Encryption::Cipher"].file).toBe("encryption/cipher.rb");
    expect(out["ActiveRecord::Encryption::Cipher"].members).toEqual(["encrypt"]);
  });

  // The rule is first-method-wins, not last-file-wins: a class reopened AFTER
  // its real definition keeps the file it already earned.
  it("keeps a class's file when a later file reopens it without methods", () => {
    const out = rubyEntities(["encryption/cipher.rb", "zz-reopen.rb"], {
      "encryption/cipher.rb": `
          module ActiveRecord
            module Encryption
              class Cipher
                def encrypt(clean_text)
                end
              end
            end
          end
        `,
      "zz-reopen.rb": `
          module ActiveRecord
            module Encryption
              class Cipher
                EXTRA = 1
              end
            end
          end
        `,
    });
    expect(out["ActiveRecord::Encryption::Cipher"].file).toBe("encryption/cipher.rb");
  });
});

describe("Ruby extractor Concern included-block class methods", () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  it("marks the singleton methods an `included do` block defines as included", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "included-rb-"));
    try {
      fs.writeFileSync(
        path.join(dir, "core.rb"),
        `
          module ActiveRecord
            module Core
              extend ActiveSupport::Concern
              included do
                class_attribute :default_shard, instance_writer: false
                def self.current_role; end
                define_model_callbacks :save
              end
              def self.outside; end
            end
          end
        `,
      );
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "core.rb"), ${JSON.stringify(dir)})
        puts JSON.generate(ex.modules["ActiveRecord::Core"][:classMethods].map { |m| [m[:name], m[:included] == true] }.to_h)
      `;
      const out = JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
      expect(out.default_shard).toBe(true);
      expect(out.current_role).toBe(true);
      expect(out.after_save).toBe(true);
      expect(out.outside).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Ruby extractor config_accessor", () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  it("credits the class and instance accessors config_accessor defines", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "config-accessor-rb-"));
    try {
      fs.writeFileSync(
        path.join(dir, "rfp.rb"),
        `
          module ActionController
            module RequestForgeryProtection
              extend ActiveSupport::Concern
              included do
                config_accessor :per_form_csrf_tokens
                config_accessor(:hidden, instance_reader: false)
              end
            end
          end
        `,
      );
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "rfp.rb"), ${JSON.stringify(dir)})
        mod = ex.modules["ActionController::RequestForgeryProtection"]
        puts JSON.generate({
          klass: mod[:classMethods].map { |m| m[:name] }.sort,
          inst: mod[:instanceMethods].map { |m| m[:name] }.sort,
        })
      `;
      const out = JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
      expect(out.klass).toEqual([
        "hidden",
        "hidden=",
        "per_form_csrf_tokens",
        "per_form_csrf_tokens=",
      ]);
      expect(out.inst).toEqual(["hidden=", "per_form_csrf_tokens", "per_form_csrf_tokens="]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Ruby extractor base.class_attribute in self.extended", () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  it("credits a class_attribute sent to the base an extended hook receives", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "extended-rb-"));
    try {
      fs.writeFileSync(
        path.join(dir, "enum.rb"),
        `
          module ActiveRecord
            module Enum
              def self.extended(base)
                base.class_attribute(:defined_enums, instance_writer: false, default: {})
              end
              def self.other(base)
                base.class_attribute(:not_a_hook)
              end
            end
          end
        `,
      );
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "enum.rb"), ${JSON.stringify(dir)})
        puts JSON.generate(ex.modules["ActiveRecord::Enum"][:classMethods].map { |m| m[:name] })
      `;
      const out = JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
      expect(out).toContain("defined_enums");
      expect(out).toContain("defined_enums?");
      expect(out).not.toContain("not_a_hook");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe(
  "Ruby extractor method_missing forwarding",
  { timeout: RUBY_SUBPROCESS_TIMEOUT_MS },
  () => {
    const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

    function forwardedMethods(src: string): Record<string, string[] | null> {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "forward-rb-"));
      try {
        fs.writeFileSync(path.join(dir, "migration.rb"), src);
        const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "migration.rb"), ${JSON.stringify(dir)})
        ex.resolve_method_missing_forwards!
        out = {}
        ex.classes.each { |fqn, info| out[fqn] = info[:forwardedMethods] }
        puts JSON.generate(out)
      `;
        return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    it("credits the names a forwarding method_missing reaches, through each hop", () => {
      const out = forwardedMethods(`
        module ActiveRecord
          module ConnectionAdapters
            module SchemaStatements
              def add_column(table_name, column_name, type); end
              private
                def quoted_scope; end
            end
            class AbstractAdapter
              include SchemaStatements
            end
            class PostgreSQLAdapter < AbstractAdapter
              def validate_foreign_key(from_table, to_table); end
            end
          end
          class Migration
            class DefaultStrategy
              private
                def method_missing(method, ...)
                  connection.send(method, ...)
                end
                def connection; end
            end
            def execution_strategy; end
            def method_missing(method, *arguments, &block)
              say_with_time "#{method}" do
                return super unless execution_strategy.respond_to?(method)
                execution_strategy.send(method, *arguments, &block)
              end
            end
          end
        end
      `);
      expect(out["ActiveRecord::Migration"]).toEqual(["add_column", "validate_foreign_key"]);
      expect(out["ActiveRecord::Migration::DefaultStrategy"]).toEqual([
        "add_column",
        "validate_foreign_key",
      ]);
    });

    it("credits nothing for a method_missing that forwards nowhere", () => {
      const out = forwardedMethods(`
        module ActiveRecord
          class Migration
            def execution_strategy; end
            def method_missing(method, *arguments, &block)
              execution_strategy.send(:fixed, *arguments)
              super
            end
          end
        end
      `);
      expect(out["ActiveRecord::Migration"]).toBeNull();
    });
  },
);

describe(
  "Ruby extractor Concern included-block includes",
  { timeout: RUBY_SUBPROCESS_TIMEOUT_MS },
  () => {
    const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

    it("reads `Const.include(Mod)` in the body that defines Const", () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "const-include-rb-"));
      try {
        fs.writeFileSync(
          path.join(dir, "client.rb"),
          `
          class RedisClient
            ConnectionError = Class.new(StandardError)
            ReadOnlyError = Class.new(ConnectionError)
            ReadOnlyError.include(HasCommand)
            ReadOnlyError.include(HasCode)
            Elsewhere.include(HasCode)
          end
        `,
        );
        const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "client.rb"), ${JSON.stringify(dir)})
        puts JSON.generate(ex.classes.transform_values { |info| info[:includes] })
      `;
        const out = JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
        expect(out).toEqual({
          RedisClient: [],
          "RedisClient::ConnectionError": [],
          "RedisClient::ReadOnlyError": ["HasCommand", "HasCode"],
        });
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    it("records an include inside `included do` as an included-hook mixin", () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "included-rb-"));
      try {
        fs.writeFileSync(
          path.join(dir, "executable.rb"),
          `
          module Job
            module Executable
              extend ActiveSupport::Concern

              included do
                include ConcurrencyControls, Schedulable
              end
            end
          end
        `,
        );
        const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "executable.rb"), ${JSON.stringify(dir)})
        m = ex.modules["Job::Executable"]
        puts JSON.generate(includes: m[:includes], mixinOrder: m[:mixinOrder], hook: m[:includedHookMixins])
      `;
        const out = JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
        expect(out.includes).toEqual(["ConcurrencyControls", "Schedulable"]);
        expect(out.mixinOrder).toEqual([{ kind: "extend", names: ["ActiveSupport::Concern"] }]);
        expect(out.hook).toEqual([
          { kind: "include", names: ["ConcurrencyControls", "Schedulable"] },
        ]);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });
  },
);

describe("Ruby extractor C extension scan", { timeout: RUBY_SUBPROCESS_TIMEOUT_MS }, () => {
  const RUBY_SCRIPT = path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb");

  it("reads classes, methods and includes a C extension defines", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "c-ext-"));
    try {
      fs.writeFileSync(
        path.join(dir, "pg.c"),
        `void init(void) {\n\trb_mPG = rb_define_module( "PG" );\n}\n`,
      );
      fs.writeFileSync(
        path.join(dir, "pg_type_map.c"),
        [
          "static VALUE",
          "pg_tmbo_add_coder( VALUE self, VALUE coder )",
          "{ return self; }",
          "void init(void) {",
          '\trb_cTypeMapByOid = rb_define_class_under( rb_mPG, "TypeMapByOid", rb_cTypeMap );',
          '\trb_cTypeMap = rb_define_class_under( rb_mPG, "TypeMap", rb_cObject );',
          '\trb_mDefaultTypeMappable = rb_define_module_under( rb_cTypeMap, "DefaultTypeMappable");',
          '\t/* dummy = rb_define_class_under( rb_mPG_TextDecoder, "Boolean", rb_cTypeMap ); */',
          '\trb_define_method( rb_cTypeMapByOid, "add_coder", pg_tmbo_add_coder, 1 );',
          '\trb_define_method( rb_cTypeMapByOid, "coders", pg_tmbo_coders, -1 );',
          '\trb_define_singleton_method( rb_cTypeMapByOid, "build", pg_tmbo_build, 0 );',
          '\trb_define_alias( rb_cTypeMapByOid, "add", "add_coder" );',
          '\t/* rb_define_method( rb_cTypeMapByOid, "documented", pg_tmbo_documented, 0 ); */',
          "\trb_include_module( rb_cTypeMapByOid, rb_mDefaultTypeMappable );",
          "}",
        ].join("\n"),
      );
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_c_ext_dir(${JSON.stringify(dir)})
        out = ex.classes.merge(ex.modules).transform_values do |i|
          { file: i[:file], superclass: i[:superclass], includes: i[:includes],
            instance: i[:instanceMethods].map { |m| [m[:name], m[:params].map { |p| p[:name] }, m[:line]] },
            singleton: i[:classMethods].map { |m| m[:name] } }
        end
        puts JSON.generate(out)
      `;
      const out = JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
      expect(Object.keys(out).sort()).toEqual([
        "PG",
        "PG::TypeMap",
        "PG::TypeMap::DefaultTypeMappable",
        "PG::TypeMapByOid",
      ]);
      expect(out["PG::TypeMapByOid"]).toEqual({
        file: "type_map_by_oid.rb",
        superclass: "PG::TypeMap",
        includes: ["PG::TypeMap::DefaultTypeMappable"],
        instance: [
          ["add_coder", ["coder"], 9],
          ["coders", ["args"], 10],
          ["add", [], 12],
          ["documented", [], 13],
        ],
        singleton: ["build"],
      });
      expect(out["PG::TypeMap::DefaultTypeMappable"].file).toBe("type_map.rb");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it("gives a reopened class its C superclass and adds nothing else under superclasses_only", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "c-ext-"));
    try {
      fs.writeFileSync(
        path.join(dir, "error.rb"),
        "module LibXML\n  module XML\n    class Error\n      def to_s; end\n    end\n  end\nend\n",
      );
      fs.writeFileSync(
        path.join(dir, "ruby_xml_error.c"),
        [
          "void init(void) {",
          '\tmLibXML = rb_define_module("LibXML");',
          '\tmXML = rb_define_module_under(mLibXML, "XML");',
          '\teXMLError = rb_define_class_under(mXML, "Error", rb_eStandardError);',
          '\tcXMLNode = rb_define_class_under(mXML, "Node", rb_cObject);',
          '\trb_define_method(eXMLError, "code", rxml_error_code, 0);',
          "}",
        ].join("\n"),
      );
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(${JSON.stringify(path.join(dir, "error.rb"))}, ${JSON.stringify(dir)})
        ex.process_c_ext_dir(${JSON.stringify(dir)}, {}, superclasses_only: true)
        out = ex.classes.transform_values do |i|
          { superclass: i[:superclass], instance: i[:instanceMethods].map { |m| m[:name] } }
        end
        puts JSON.generate(out)
      `;
      const out = JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
      expect(out).toEqual({
        "LibXML::XML::Error": { superclass: "StandardError", instance: ["to_s"] },
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it("reads rb_define_const, pg_define_coder and errorcodes.def", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "c-ext-"));
    try {
      fs.writeFileSync(
        path.join(dir, "pg.c"),
        [
          "void init(void) {",
          '\trb_mPG = rb_define_module( "PG" );',
          '\trb_eServerError = rb_define_class_under( rb_mPG, "ServerError", rb_cObject );',
          '\trb_mPG_TextDecoder = rb_define_module_under( rb_mPG, "TextDecoder" );',
          '\trb_cPG_Coder = rb_define_class_under( rb_mPG, "Coder", rb_cObject );',
          '\trb_define_const( rb_cPG_Coder, "FORMAT_ERROR_MASK", INT2NUM(12) );',
          '\t/* dummy = rb_define_class_under( rb_mPG_TextDecoder, "Boolean", rb_cPG_Coder ); */',
          '\tpg_define_coder( "Boolean", pg_text_dec_boolean, rb_cPG_Coder, rb_mPG_TextDecoder );',
          '\trb_mPG_BinaryFormatting = rb_define_module_under( rb_cPG_Coder, "BinaryFormatting" );',
          "}",
        ].join("\n"),
      );
      fs.writeFileSync(
        path.join(dir, "a_binary.c"),
        [
          "void init_binary(void) {",
          '\trb_mPG_BinaryEncoder = rb_define_module_under( rb_mPG, "BinaryEncoder" );',
          '\t/* dummy = rb_define_class_under( rb_mPG_BinaryEncoder, "Int2", rb_cPG_Coder ); */',
          '\tpg_define_coder( "Int2", pg_bin_enc_int2, rb_cPG_Coder, rb_mPG_BinaryEncoder );',
          "}",
        ].join("\n"),
      );
      fs.writeFileSync(
        path.join(dir, "errorcodes.def"),
        [
          "{",
          '  VALUE klass = define_error_class( "ConnectionException", NULL );',
          '  register_error_class( "08", klass );',
          "}",
          "{",
          '  VALUE klass = define_error_class( "ConnectionDoesNotExist", "08" );',
          '  register_error_class( "08003", klass );',
          "}",
        ].join("\n"),
      );
      const driver = `
        require_relative ${JSON.stringify(RUBY_SCRIPT)}
        require "json"
        ex = ApiExtractor.new
        ex.process_c_ext_dir(${JSON.stringify(dir)}, { "pg_errors.c" => "exceptions.rb" })
        puts JSON.generate(
          consts: ex.file_constants,
          decode: ex.classes["PG::TextDecoder::Boolean"][:instanceMethods].map { |m| [m[:name], m[:params]] },
          includes: %w[PG::TextDecoder::Boolean PG::BinaryEncoder::Int2].map { |f| ex.classes[f][:includes] },
          errors: %w[PG::ConnectionException PG::ConnectionDoesNotExist].map { |f| [ex.classes[f][:file], ex.classes[f][:superclass]] })
      `;
      const out = JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
      expect(out.consts["coder.rb"]).toEqual({
        FORMAT_ERROR_MASK: { kind: "c", namespace: "PG::Coder" },
      });
      expect(out.consts["text_decoder/boolean.rb"]).toEqual({
        CFUNC: { kind: "c", namespace: "PG::TextDecoder::Boolean" },
      });
      expect(out.consts["binary_encoder/int2.rb"]).toEqual({
        CFUNC: { kind: "c", namespace: "PG::BinaryEncoder::Int2" },
      });
      expect(out.includes).toEqual([[], ["PG::Coder::BinaryFormatting"]]);
      expect(out.decode).toEqual([["decode", [{ name: "args", kind: "rest" }]]]);
      expect(out.errors).toEqual([
        ["exceptions.rb", "PG::ServerError"],
        ["exceptions.rb", "PG::ConnectionException"],
      ]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe(
  "Ruby extractor Migration[] superclass and lambda-block scopes",
  {
    timeout: RUBY_SUBPROCESS_TIMEOUT_MS,
  },
  () => {
    function extract(
      src: string,
    ): Record<string, { superclass?: string; constantized?: boolean; params: unknown[] }> {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aref-rb-"));
      try {
        fs.writeFileSync(path.join(dir, "m.rb"), src);
        const driver = `
        require_relative ${JSON.stringify(path.join(HERE, "../../lib/api-compare/extract-ruby-api.rb"))}
        require "json"
        ex = ApiExtractor.new
        ex.process_file(File.join(${JSON.stringify(dir)}, "m.rb"), ${JSON.stringify(dir)})
        classes = ex.classes.transform_values { |info| { superclass: info[:superclass] } }
        guards = ex.classes.transform_values { |info| info[:superclassGuard] }.compact
        resolve_superclass_guards!([{ modules: ex.modules, classes: classes, superclassGuards: guards }])
        out = {}
        ex.classes.each do |fqn, info|
          out[fqn] = { superclass: classes[fqn][:superclass], constantized: !!info[:constantizedSuperclass], params: info[:classMethods].map { |m| [m[:name], m[:params].size] } }
        end
        puts JSON.generate(out)
      `;
        return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8" }));
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    it("reads `Migration[7.2]` as the Migration superclass", () => {
      const out = extract("class CreateFoo < ActiveRecord::Migration[7.2]\nend\n");
      expect(out.CreateFoo.superclass).toBe("ActiveRecord::Migration");
    });

    it("reads an `Object`-or-parent ternary superclass as its else arm", () => {
      const out = extract("class Adapter < (V::MAJOR == 7 ? Object : AbstractAdapter)\nend\n");
      expect(out.Adapter.superclass).toBe("AbstractAdapter");
    });

    it("does not read a ternary superclass whose then arm is not Object", () => {
      const out = extract("class Adapter < (flag ? Base : AbstractAdapter)\nend\n");
      expect(out.Adapter.superclass).not.toBe("AbstractAdapter");
    });

    it("keeps the first superclass of a class defined twice", () => {
      const out = extract("class Dup < First\nend\nclass Dup < Second\nend\nclass Dup\nend\n");
      expect(out.Dup.superclass).toBe("First");
    });

    it("reads the superclass off the definition that names it", () => {
      const out = extract("class Late\nend\nclass Late < Parent\nend\n");
      expect(out.Late.superclass).toBe("Parent");
    });

    it("reads a superclass held in a local variable of the same body", () => {
      const out = extract(
        "module M\n  base = ::A::Base\n  class Child < base\n  end\n  module N\n    class Other < base\n    end\n  end\nend\n",
      );
      expect(out["M::Child"].superclass).toBe("::A::Base");
      expect(out["M::N::Other"].superclass).toBeNull();
    });

    it("reads the `defined?` arm of a local superclass when its constant is ported", () => {
      const src =
        "module M\n  base =\n    if defined?(A::Base)\n      A::Base\n    else\n      Fallback\n    end\n  class Child < base\n  end\nend\n";
      expect(extract(`module A\n  class Base\n  end\nend\n${src}`)["M::Child"].superclass).toBe(
        "A::Base",
      );
      expect(extract(src)["M::Child"].superclass).toBe("Fallback");
    });

    it("looks the `defined?` constant of a local superclass up lexically", () => {
      const src = (ref: string) =>
        `module M\n  class Base\n  end\n  base = if defined?(${ref}) then ${ref} else Object end\n  class Child < base\n  end\nend\n`;
      expect(extract(src("Base"))["M::Child"].superclass).toBe("Base");
      expect(extract(src("::Base"))["M::Child"].superclass).toBe("Object");
    });

    it("does not read a block param as the local it shadows", () => {
      const out = extract(
        "module M\n  base = A\n  [B].each do |base|\n    class Inner < base\n    end\n  end\n  class Outer < base\n  end\nend\n",
      );
      expect(out["M::Inner"].superclass).toBeNull();
      expect(out["M::Outer"].superclass).toBe("A");
    });

    it("records no superclass for a local that does not hold one constant", () => {
      const assigns = [
        "base = pick",
        "base = Struct.new(:a)",
        "base = pick::Base",
        "base = A\n  base = B",
        "base = A\n  base ||= A",
        "base = A\n  base, x = pick",
        "base = A\n  x, (y, *base) = pick",
      ];
      const out = extract(
        assigns.map((a, i) => `module M${i}\n  ${a}\n  class C < base\n  end\nend\n`).join(""),
      );
      expect(assigns.map((_, i) => out[`M${i}::C`].superclass)).toEqual(assigns.map(() => null));
    });

    it("marks a `.constantize` superclass as having no static superclass", () => {
      const out = extract("class Ctl < Devise.parent_controller.constantize\nend\n");
      expect(out.Ctl.superclass).toBeNull();
      expect(out.Ctl.constantized).toBe(true);
    });

    it("reads a `lambda { |a, b| }` scope's block params", () => {
      const out = extract("class Msg\n  scope :ready, lambda { |a, b| where(a: a) }\nend\n");
      expect(out.Msg.params).toEqual([["ready", 2]]);
    });
  },
);
