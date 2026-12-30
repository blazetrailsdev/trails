import "./constants.test-help.generated.js";
import { onLoad } from "@blazetrails/activesupport";
import type { TestCase } from "@blazetrails/activesupport/test-case";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { include } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type { Configuration } from "./configuration.js";
import { Flipper } from "./flipper.js";
import type { NamedConfiguration } from "./named-configuration.js";

type MemoryAdapter = InstanceType<typeof Flipper.Adapters.Memory>;

const NAMED_TEST_ADAPTERS = new Map<
  NamedConfiguration,
  { adapter: MemoryAdapter; version: number }
>();

export const TestHelp = {
  flipperConfigure(): void {
    const adapter = new Flipper.Adapters.Memory();

    Flipper.configure((config) => {
      config.adapter(() => adapter);
      config.default(() => Flipper.new(config.adapter()));
      this.flipperConfigureNamedInstances(config);
    });

    Flipper.instance = null;
  },

  async flipperReset(): Promise<void> {
    try {
      for (const feature of await Flipper.features()) await feature.remove();
    } catch (e) {
      if (e instanceof Exception && !(e instanceof StandardError)) throw e;
    }

    for (const named of this.pruneNamedTestAdapters(Flipper.configuration)) {
      const testAdapter = this.namedTestAdapters().get(named);
      if (testAdapter) {
        for (const feature of await Flipper.new(testAdapter.adapter).features()) {
          await feature.remove();
        }
      }

      if (testAdapter == null || testAdapter.version !== named.version) {
        this.installNamedTestAdapter(named);
      }
    }

    Flipper.instance = null;
    Flipper.resetNamedInstances();
  },

  /** @internal */
  flipperConfigureNamedInstances(config: Configuration = Flipper.configuration): void {
    const namedConfigurations = this.pruneNamedTestAdapters(config);
    for (const named of namedConfigurations) this.installNamedTestAdapter(named);
  },

  /** @internal */
  namedTestAdapters(): typeof NAMED_TEST_ADAPTERS {
    return NAMED_TEST_ADAPTERS;
  },

  /** @internal */
  pruneNamedTestAdapters(config: Configuration): NamedConfiguration[] {
    const namedConfigurations = Flipper.namedConfigurations(config);
    const namedTestAdapters = this.namedTestAdapters();
    for (const named of namedTestAdapters.keys()) {
      if (!namedConfigurations.includes(named)) namedTestAdapters.delete(named);
    }
    return namedConfigurations;
  },

  /** @internal */
  installNamedTestAdapter(named: NamedConfiguration): void {
    const namedAdapter = new Flipper.Adapters.Memory();
    named.adapter(() => namedAdapter);
    named.default(() => Flipper.new(named.adapter()));
    this.namedTestAdapters().set(named, { adapter: namedAdapter, version: named.version });
  },
};

onLoad("active_support_test_case", function (this: typeof TestCase) {
  TestHelp.flipperConfigure();

  include(this, TestHelp);

  this.setup(":flipperReset");
});
