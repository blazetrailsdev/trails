import { beforeEach, describe, it } from "vitest";
import {
  ActiveSupportJSON,
  Logger,
  ToJsonWithActiveSupportEncoder,
  squish,
  with as with_,
} from "@blazetrails/activesupport";
import {
  assertDeprecated,
  assertNotDeprecated,
} from "@blazetrails/activesupport/testing/deprecation";
import { deprecator } from "../../../lib/action-controller/deprecator.js";
import { assertEqual } from "@blazetrails/activesupport/testing/assertions";
import "../../support/abstract-unit.js";
import { Base } from "../../../lib/action-controller/base.js";
import { TestCase } from "../../../lib/action-controller/test-case.js";

describe("RenderJsonTest", () => {
  class JsonRenderable {
    asJson(options: { except?: string[] } | null = {}): Record<string, string> {
      const hash: Record<string, string> = { a: "b", c: "d", e: "f" };
      for (const key of options?.except ?? []) delete hash[key];
      return hash;
    }

    toJSON(_options: Record<string, unknown> = {}): unknown {
      return ToJsonWithActiveSupportEncoder.toJSON.call(this, { except: ["c", "e"] });
    }
  }

  class InspectOptions {
    asJson(options: Record<string, unknown> = {}): Record<string, unknown> {
      return { options: options };
    }
  }

  class TestController extends Base {
    static {
      this.protectFromForgery();
    }

    static override controllerPath(): string {
      return "test";
    }

    async renderJsonNil() {
      await this.render({ json: null });
    }

    async renderJsonHelloWorld() {
      await this.render({ json: ActiveSupportJSON.encode({ hello: "world" }) });
    }

    async renderJsonHelloWorldWithStatus() {
      await this.render({ json: ActiveSupportJSON.encode({ hello: "world" }), status: 401 });
    }

    async renderJsonHelloWorldWithCallback() {
      await this.render({ json: ActiveSupportJSON.encode({ hello: "world" }), callback: "alert" });
    }

    async renderJsonUnsafeCharsWithCallback() {
      await this.render({ json: { hello: "\u2028\u2029<script>" }, callback: "alert" });
    }

    async renderJsonUnsafeCharsWithoutCallback() {
      await this.render({ json: { hello: "\u2028\u2029<script>" } });
    }

    async renderJsonWithCustomContentType() {
      await this.render({
        json: ActiveSupportJSON.encode({ hello: "world" }),
        contentType: "text/javascript",
      });
    }

    async renderSymbolJson() {
      await this.render({ json: ActiveSupportJSON.encode({ hello: "world" }) });
    }

    async renderJsonWithRenderToString() {
      await this.render({ json: { hello: await this.renderToString({ partial: "partial" }) } });
    }

    async renderJsonWithExtraOptions() {
      await this.render({ json: new JsonRenderable(), except: ["c", "e"] } as { json: unknown });
    }

    async renderJsonWithoutOptions() {
      await this.render({ json: new JsonRenderable() });
    }

    async renderJsonInspectOptions() {
      await this.render({ json: new InspectOptions() });
    }
  }

  class RenderJsonTest extends TestCase {
    static {
      this.tests(TestController);
    }
  }

  let tc: RenderJsonTest;

  beforeEach(async ({ task }) => {
    tc = new RenderJsonTest(task.name);
    await tc.beforeSetup();
    tc.setup();
    TestController.logger = new Logger(null);

    tc.request.host = "www.nextangle.com";
  });

  it("render json nil", async () => {
    await tc.get("renderJsonNil");
    assertEqual("null", tc.response.body);
    assertEqual("application/json", tc.response.mediaType);
  });

  it("render json", async () => {
    await tc.get("renderJsonHelloWorld");
    assertEqual('{"hello":"world"}', tc.response.body);
    assertEqual("application/json", tc.response.mediaType);
  });

  it("render json with status", async () => {
    await tc.get("renderJsonHelloWorldWithStatus");
    assertEqual('{"hello":"world"}', tc.response.body);
    assertEqual(401, tc.response.status);
  });

  it("render json with callback", async () => {
    await tc.get("renderJsonHelloWorldWithCallback", { xhr: true });
    assertEqual('/**/alert({"hello":"world"})', tc.response.body);
    assertEqual("text/javascript", tc.response.mediaType);
  });

  const msg = squish(`
    Setting action_controller.escape_json_responses = true is deprecated and will have no effect in Rails 8.2.
    Set it to \`false\`, or remove the config.
  `);
  const escapeHost = () => TestController as unknown as { escapeJsonResponses: unknown };

  it("render json with callback escapes js chars", async () => {
    await tc.get("renderJsonUnsafeCharsWithCallback", { xhr: true });
    assertEqual('/**/alert({"hello":"\\u2028\\u2029\\u003cscript\\u003e"})', tc.response.body);
    assertEqual("text/javascript", tc.response.mediaType);
  });

  it("render json with new default and without callback does not escape js chars", async () => {
    await assertDeprecated(msg, deprecator(), () =>
      with_(escapeHost(), { escapeJsonResponses: false }, async () => {
        await tc.get("renderJsonUnsafeCharsWithoutCallback");
        assertEqual('{"hello":"\u2028\u2029<script>"}', tc.response.body);
        assertEqual("application/json", tc.response.mediaType);
      }),
    );
  });

  it("render json with optional escape option is not deprecated", async () => {
    const beforeEscapeJsonResponses = escapeHost().escapeJsonResponses;
    try {
      await assertNotDeprecated(deprecator(), () => {
        escapeHost().escapeJsonResponses = false;
      });

      await tc.get("renderJsonUnsafeCharsWithoutCallback");
      assertEqual('{"hello":"\u2028\u2029<script>"}', tc.response.body);
      assertEqual("application/json", tc.response.mediaType);
    } finally {
      deprecator().silence(() => {
        escapeHost().escapeJsonResponses = beforeEscapeJsonResponses;
      });
    }
  });

  it("render json with redundant escape option is deprecated", async () => {
    const beforeEscapeJsonResponses = escapeHost().escapeJsonResponses;
    try {
      await assertDeprecated(msg, deprecator(), () => {
        escapeHost().escapeJsonResponses = true;
      });

      await tc.get("renderJsonUnsafeCharsWithoutCallback");
      assertEqual('{"hello":"\\u2028\\u2029\\u003cscript\\u003e"}', tc.response.body);
      assertEqual("application/json", tc.response.mediaType);
    } finally {
      deprecator().silence(() => {
        escapeHost().escapeJsonResponses = beforeEscapeJsonResponses;
      });
    }
  });

  it("set escape json responses class method is deprecated", async () => {
    const beforeEscapeJsonResponses = escapeHost().escapeJsonResponses;
    try {
      await assertDeprecated(msg, deprecator(), () => {
        escapeHost().escapeJsonResponses = true;
      });

      await tc.get("renderJsonUnsafeCharsWithoutCallback");
      assertEqual('{"hello":"\\u2028\\u2029\\u003cscript\\u003e"}', tc.response.body);
      assertEqual("application/json", tc.response.mediaType);
    } finally {
      deprecator().silence(() => {
        escapeHost().escapeJsonResponses = beforeEscapeJsonResponses;
      });
    }
  });

  it("set escape json responses controller method is deprecated", async () => {
    const beforeEscapeJsonResponses = escapeHost().escapeJsonResponses;
    try {
      await assertDeprecated(msg, deprecator(), () => {
        escapeHost().escapeJsonResponses = true;
      });

      await tc.get("renderJsonUnsafeCharsWithoutCallback");
      assertEqual('{"hello":"\\u2028\\u2029\\u003cscript\\u003e"}', tc.response.body);
      assertEqual("application/json", tc.response.mediaType);
    } finally {
      deprecator().silence(() => {
        escapeHost().escapeJsonResponses = beforeEscapeJsonResponses;
      });
    }
  });

  it("render json with custom content type", async () => {
    await tc.get("renderJsonWithCustomContentType", { xhr: true });
    assertEqual('{"hello":"world"}', tc.response.body);
    assertEqual("text/javascript", tc.response.mediaType);
  });

  it("render symbol json", async () => {
    await tc.get("renderSymbolJson");
    assertEqual('{"hello":"world"}', tc.response.body);
    assertEqual("application/json", tc.response.mediaType);
  });

  it("render json with render to string", async () => {
    await tc.get("renderJsonWithRenderToString");
    assertEqual('{"hello":"partial html"}', tc.response.body);
    assertEqual("application/json", tc.response.mediaType);
  });

  it("render json forwards extra options", async () => {
    await tc.get("renderJsonWithExtraOptions");
    assertEqual('{"a":"b"}', tc.response.body);
    assertEqual("application/json", tc.response.mediaType);
  });

  it("render json calls to json from object", async () => {
    await tc.get("renderJsonWithoutOptions");
    assertEqual('{"a":"b"}', tc.response.body);
  });

  it("render json avoids view options", async () => {
    await tc.get("renderJsonInspectOptions");
    assertEqual('{"options":{}}', tc.response.body);
  });
});
