import { Set } from "@blazetrails/ruby-compat/set";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Adapter } from "../lib/adapter.js";
import { Cloud } from "../lib/cloud.js";
import { Flipper } from "../lib/flipper.js";
import { stubRequest } from "./support/webmock.js";

type Group = InstanceType<typeof Flipper.Types.Group>;
type Memoizable = InstanceType<typeof Flipper.Adapters.Memoizable>;

describe("Flipper", () => {
  describe(".reserved_key?", () => {
    it("is true for keys starting with __flipper", () => {
      expect(Flipper.isReservedKey("__flipper_sync_version__")).toBe(true);
      expect(Flipper.isReservedKey("__flipper")).toBe(true);
    });

    it("is false for other keys", () => {
      expect(Flipper.isReservedKey("search")).toBe(false);
      expect(Flipper.isReservedKey("__probe__")).toBe(false);
      expect(Flipper.isReservedKey("my__flipper")).toBe(false);
    });
  });

  describe(".new", () => {
    it("returns new instance of dsl", () => {
      const instance = Flipper.new({} as Adapter);
      expect(instance).toBeInstanceOf(Flipper.DSL);
    });
  });

  describe(".configure", () => {
    it("yield configuration instance", () => {
      Flipper.configure((config) => {
        expect(config).toBeInstanceOf(Flipper.Configuration);
      });
    });
  });

  describe(".configuration", () => {
    it("returns configuration instance", () => {
      expect(Flipper.configuration).toBeInstanceOf(Flipper.Configuration);
    });
  });

  describe(".configuration=", () => {
    it("sets configuration instance", () => {
      const configuration = new Flipper.Configuration();
      Flipper.configuration = configuration;
      expect(Flipper.configuration).toBe(configuration);
    });
  });

  describe(".instance", () => {
    it("returns DSL instance using result of default invocation", () => {
      const instance = Flipper.new(new Flipper.Adapters.Memory());
      Flipper.configure((config) => config.default(() => instance));
      expect(Flipper.instance).toBe(instance);
      expect(Flipper.instance).toBe(Flipper.instance);
    });

    it("is reset when configuration is changed", () => {
      Flipper.configure((config) =>
        config.default(() => Flipper.new(new Flipper.Adapters.Memory())),
      );
      const originalInstance = Flipper.instance;

      const newConfig = new Flipper.Configuration();
      newConfig.default(() => Flipper.new(new Flipper.Adapters.Memory()));
      Flipper.configuration = newConfig;

      expect(Flipper.instance).not.toBe(originalInstance);
    });
  });

  describe(".instance=", () => {
    it("updates Flipper.instance", () => {
      const instance = Flipper.new(new Flipper.Adapters.Memory());
      Flipper.instance = instance;
      expect(Flipper.instance).toBe(instance);
    });
  });

  describe("delegation to instance", () => {
    const group = new Flipper.Types.Group("admins");
    const actor = new Flipper.Actor("1", { plan: "basic" });
    const expression = Flipper.property("plan").eq("basic");

    beforeEach(() => {
      Flipper.configure((config) =>
        config.default(() => Flipper.new(new Flipper.Adapters.Memory())),
      );
    });

    it("delegates enabled? to instance", async () => {
      expect(await Flipper.isEnabled("search")).toEqualRuby(
        await Flipper.instance.isEnabled("search"),
      );
      await Flipper.instance.enable("search");
      expect(await Flipper.isEnabled("search")).toEqualRuby(
        await Flipper.instance.isEnabled("search"),
      );
    });

    it("delegates enable to instance", async () => {
      await Flipper.enable("search");
      expect(await Flipper.instance.isEnabled("search")).toBe(true);
    });

    it("delegates disable to instance", async () => {
      await Flipper.disable("search");
      expect(await Flipper.instance.isEnabled("search")).toBe(false);
    });

    it("delegates expression to instance", async () => {
      expect(await Flipper.expression("search")).toBeNull();

      const expression = Flipper.property("plan").eq("basic");
      await Flipper.instance.enableExpression("search", expression);

      expect(await Flipper.expression("search")).toEqualRuby(expression);
    });

    it("delegates enable_expression to instance", async () => {
      await Flipper.enableExpression("search", expression);
      expect(await Flipper.instance.isEnabled("search", actor)).toBe(true);
    });

    it("delegates disable_expression to instance", async () => {
      await Flipper.disableExpression("search");
      expect(await Flipper.instance.isEnabled("search", actor)).toBe(false);
    });

    it("delegates add_expression to instance", async () => {
      await Flipper.addExpression("search", expression);
      expect(await Flipper.instance.isEnabled("search", actor)).toBe(true);
    });

    it("delegates remove_expression to instance", async () => {
      await Flipper.enableExpression("search", Flipper.any(expression));
      expect(await Flipper.instance.isEnabled("search", actor)).toBe(true);
      await Flipper.removeExpression("search", expression);
      expect(await Flipper.instance.isEnabled("search", actor)).toBe(false);
    });

    it("delegates enable_actor to instance", async () => {
      await Flipper.enableActor("search", actor);
      expect(await Flipper.instance.isEnabled("search", actor)).toBe(true);
    });

    it("delegates disable_actor to instance", async () => {
      await Flipper.disableActor("search", actor);
      expect(await Flipper.instance.isEnabled("search", actor)).toBe(false);
    });

    it("delegates enable_group to instance", async () => {
      await Flipper.enableGroup("search", group);
      expect(await Flipper.instance.get("search").enabledGroups()).toInclude(group);
    });

    it("delegates disable_group to instance", async () => {
      await Flipper.disableGroup("search", group);
      expect(await Flipper.instance.get("search").enabledGroups()).not.toInclude(group);
    });

    it("delegates enable_percentage_of_actors to instance", async () => {
      await Flipper.enablePercentageOfActors("search", 5);
      expect(await Flipper.instance.get("search").percentageOfActorsValue()).toBe(5);
    });

    it("delegates disable_percentage_of_actors to instance", async () => {
      await Flipper.disablePercentageOfActors("search");
      expect(await Flipper.instance.get("search").percentageOfActorsValue()).toBe(0);
    });

    it("delegates enable_percentage_of_time to instance", async () => {
      await Flipper.enablePercentageOfTime("search", 5);
      expect(await Flipper.instance.get("search").percentageOfTimeValue()).toBe(5);
    });

    it("delegates disable_percentage_of_time to instance", async () => {
      await Flipper.disablePercentageOfTime("search");
      expect(await Flipper.instance.get("search").percentageOfTimeValue()).toBe(0);
    });

    it("delegates features to instance", async () => {
      await Flipper.instance.add("search");
      expect(await Flipper.features()).toEqualRuby(await Flipper.instance.features());
      expect(await Flipper.features()).toInclude(Flipper.instance.get("search"));
    });

    it("delegates feature to instance", () => {
      expect(Flipper.feature("search")).toEqualRuby(Flipper.instance.feature("search"));
    });

    it("delegates [] to instance", () => {
      expect(Flipper.get("search")).toEqualRuby(Flipper.instance.get("search"));
    });

    it("delegates preload to instance", async () => {
      await Flipper.instance.enable("search");
      expect(await Flipper.preload(["search"])).toEqualRuby(
        await Flipper.instance.preload(["search"]),
      );
    });

    it("delegates preload_all to instance", async () => {
      await Flipper.instance.enable("search");
      await Flipper.instance.enable("stats");
      expect(await Flipper.preloadAll()).toEqualRuby(await Flipper.instance.preloadAll());
    });

    it("delegates add to instance", async () => {
      expect(await Flipper.add("search")).toEqualRuby(await Flipper.instance.add("search"));
    });

    it("delegates exist? to instance", async () => {
      expect(await Flipper.isExist("search")).toEqualRuby(await Flipper.instance.isExist("search"));
    });

    it("delegates remove to instance", async () => {
      expect(await Flipper.remove("search")).toEqualRuby(await Flipper.instance.remove("search"));
    });

    it("delegates import to instance", async () => {
      const other = Flipper.new(new Flipper.Adapters.Memory());
      await other.enable("search");
      await Flipper.import(other);
      expect(await Flipper.isEnabled("search")).toBe(true);
    });

    it("delegates export to instance", async () => {
      await Flipper.enable("search");
      expect(await Flipper.export()).toEqualRuby(await Flipper.adapter.export());
      expect(await Flipper.export({ format: "json" })).toEqualRuby(
        await Flipper.adapter.export({ format: "json" }),
      );
    });

    it("delegates adapter to instance", () => {
      expect(Flipper.adapter).toEqualRuby(Flipper.instance.adapter);
    });

    it("delegates adapter_stack to instance", () => {
      expect(Flipper.adapterStack()).toEqual(Flipper.instance.adapterStack());
      expect(Flipper.adapterStack()).toEqual("memoizable -> memory");
    });

    it("delegates memoize= to instance", () => {
      expect((Flipper.adapter as Memoizable).isMemoizing()).toBe(false);
      Flipper.memoize = true;
      expect((Flipper.adapter as Memoizable).isMemoizing()).toBe(true);
    });

    it("delegates memoizing? to instance", () => {
      expect(Flipper.isMemoizing()).toEqual((Flipper.adapter as Memoizable).isMemoizing());
    });

    it("delegates read_only? to instance", () => {
      expect(Flipper.isReadOnly()).toEqual(Flipper.adapter.isReadOnly());
    });

    it("delegates sync stuff to instance and does nothing", async () => {
      expect(await Flipper.sync()).toBeNull();
      expect(Flipper.syncSecret).toBeNull();
    });

    it("delegates sync stuff to instance for Flipper::Cloud", async () => {
      const stub = stubRequest(
        "GET",
        "https://www.flippercloud.io/adapter/features?exclude_gate_names=true",
        { body: '{"features": {}}' },
      );
      const cloudConfiguration = new Cloud.Configuration({
        token: "asdf",
        syncSecret: "tasty",
      });

      Flipper.configure((config) => config.default(() => new Cloud.DSL(cloudConfiguration)));
      await Flipper.sync();
      expect(Flipper.syncSecret).toEqual("tasty");
      expect(stub).toHaveBeenCalledWith(
        expect.objectContaining({ "flipper-cloud-token": "asdf" }),
        null,
      );
    });
  });

  describe(".register", () => {
    it("adds a group to the group_registry", () => {
      const registry = new Flipper.Registry<Group>();
      Flipper.groupsRegistry = registry;
      const group = Flipper.register(":admins", (actor) => actor.isAdmin());
      expect(registry.get("admins")).toEqualRuby(group);
    });

    it("adds a group to the group_registry for string name", () => {
      const registry = new Flipper.Registry<Group>();
      Flipper.groupsRegistry = registry;
      const group = Flipper.register("admins", (actor) => actor.isAdmin());
      expect(registry.get("admins")).toEqualRuby(group);
    });

    it("raises exception if group already registered", () => {
      Flipper.register("admins", () => {});

      expect(() => Flipper.register("admins", () => {})).toThrow(
        new Flipper.DuplicateGroup("Group :admins has already been registered"),
      );
    });
  });

  describe(".groups", () => {
    it("returns array of group instances", () => {
      const admins = Flipper.register("admins", (actor) => actor.isAdmin());
      const previewFeatures = Flipper.register("preview_features", (actor) =>
        actor.isPreviewFeatures(),
      );
      expect(Flipper.groups()).toEqualRuby(new Set([admins, previewFeatures]));
    });
  });

  describe(".group_names", () => {
    it("returns array of group names", () => {
      Flipper.register("admins", (actor) => actor.isAdmin());
      Flipper.register("preview_features", (actor) => actor.isPreviewFeatures());
      expect(Flipper.groupNames()).toEqual(new Set(["admins", "preview_features"]));
    });
  });

  describe(".unregister_groups", () => {
    it("clear group registry", () => {
      const clear = vi.spyOn(Flipper.groupsRegistry, "clear");
      Flipper.unregisterGroups();
      expect(clear).toHaveBeenCalledOnce();
    });
  });

  describe(".group_exists", () => {
    it("returns true if the group is already created", () => {
      Flipper.register("admins", (actor) => actor.isAdmin());
      expect(Flipper.isGroupExists("admins")).toEqual(true);
    });

    it("returns false when the group is not yet registered", () => {
      expect(Flipper.isGroupExists("non_existing")).toEqual(false);
    });
  });

  describe(".group", () => {
    describe("for registered group", () => {
      let group: InstanceType<typeof Flipper.Types.Group>;
      beforeEach(() => {
        group = Flipper.register("admins", () => {});
      });

      it("returns group", () => {
        expect(Flipper.group("admins")).toEqualRuby(group);
      });

      it("returns group with string key", () => {
        expect(Flipper.group("admins")).toEqualRuby(group);
      });
    });

    describe("for unregistered group", () => {
      let group: InstanceType<typeof Flipper.Types.Group>;
      beforeEach(() => {
        group = Flipper.group("cats");
      });

      it("returns group", () => {
        expect(group).toBeInstanceOf(Flipper.Types.Group);
        expect(group.name).toEqual("cats");
      });

      it("does not add group to registry", () => {
        expect(Flipper.isGroupExists(group.name)).toBe(false);
      });
    });
  });

  describe(".groups_registry", () => {
    it("returns a registry instance", () => {
      expect(Flipper.groupsRegistry).toBeInstanceOf(Flipper.Registry);
    });
  });

  describe(".groups_registry=", () => {
    it("sets groups_registry registry", () => {
      const registry = new Flipper.Registry<Group>();
      Flipper.groupsRegistry = registry;
      expect(Flipper["_groupsRegistry"]).toEqualRuby(registry);
    });
  });

  describe(".constant", () => {
    it("returns Flipper::Expression::Constant instance", () => {
      expect(Flipper.constant(false)).toEqualRuby(new Flipper.Expression.Constant(false));
      expect(Flipper.constant("string")).toEqualRuby(new Flipper.Expression.Constant("string"));
    });
  });

  describe(".property", () => {
    it("returns Flipper::Expressions::Property expression", () => {
      expect(Flipper.property("name")).toEqualRuby(Flipper.Expression.build({ Property: "name" }));
    });
  });

  describe(".boolean", () => {
    it("returns Flipper::Expressions::Boolean expression", () => {
      expect(Flipper.boolean(true)).toEqualRuby(Flipper.Expression.build({ Boolean: true }));
      expect(Flipper.boolean(false)).toEqualRuby(Flipper.Expression.build({ Boolean: false }));
    });
  });

  describe(".random", () => {
    it("returns Flipper::Expressions::Random expression", () => {
      expect(Flipper.random(100)).toEqualRuby(Flipper.Expression.build({ Random: 100 }));
    });
  });

  describe(".any", () => {
    const ageExpression = Flipper.property("age").gte(21);
    const planExpression = Flipper.property("plan").eq("basic");

    it("returns Flipper::Expressions::Any instance", () => {
      expect(Flipper.any(ageExpression, planExpression)).toEqualRuby(
        Flipper.Expression.build({ Any: [ageExpression, planExpression] }),
      );
    });
  });

  describe(".all", () => {
    const ageExpression = Flipper.property("age").gte(21);
    const planExpression = Flipper.property("plan").eq("basic");

    it("returns Flipper::Expressions::All instance", () => {
      expect(Flipper.all(ageExpression, planExpression)).toEqualRuby(
        Flipper.Expression.build({ All: [ageExpression, planExpression] }),
      );
    });
  });
});
