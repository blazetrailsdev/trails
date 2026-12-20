import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Application } from "../../lib/application.js";
import { Generators } from "../../lib/generators.js";
import { Trails } from "../../lib/trails.js";
import "../../lib/test-unit/trailtie.js";
import { TestCase } from "../../lib/generators/test-case.js";

class ChannelGeneratorTrailsApp extends Application {}
class TestApp {}
class ChannelGeneratorTrailsTest extends TestCase {}
ChannelGeneratorTrailsTest.destination(Dir.mktmpdir());
registerSpecType(/^ChannelGeneratorTrailsTest$/, ChannelGeneratorTrailsTest);
let t: TestCase;
let oldNamespace: typeof Generators.namespace;

beforeAll(async () => {
  await ChannelGeneratorTrailsApp.instance().loadGenerators();
  const { ChannelGenerator } =
    await import("../../lib/generators/trails/channel/channel-generator.js");
  ChannelGeneratorTrailsTest.tests(ChannelGenerator);
});

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
  Trails.application = ChannelGeneratorTrailsApp.instance();
  File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
  oldNamespace = Generators.namespace;
  Generators.namespace = TestApp;
});

afterEach(() => {
  Generators.namespace = oldNamespace;
  Trails.application = null;
});

describe("ChannelGeneratorTrailsTest", () => {
  it("namespaced channel is created under the namespace directory", async () => {
    await t.runGenerator(["chat", "--skip-javascript"]);

    await t.assertFile("app/channels/test_app/chat-channel.ts", (content: string) => {
      expect(content).toMatch(
        /import \* as ApplicationCable from "\.\.\/application-cable\/channel\.ts";/,
      );
      expect(content).toMatch(/^export class ChatChannel extends ApplicationCable\.Channel/m);
    });
  });
});
