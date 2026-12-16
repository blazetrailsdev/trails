import { afterEach, beforeEach, describe, it } from "vitest";
import { assert } from "@blazetrails/activesupport/testing/assertions";
import {
  assertEventReported,
  withDebugEventReporting,
} from "@blazetrails/activesupport/testing/event-reporter-assertions";
import { block } from "@blazetrails/ruby-compat/hash";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { constSet, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbCNumeric } from "@blazetrails/ruby-compat/object";
import { ActionController } from "../../../lib/namespaces.js";
import { FIXTURE_LOAD_PATH } from "../../support/abstract-unit.js";
import "../../../lib/action-controller/structured-event-subscriber.js";
import { Base } from "../../../lib/action-controller/base.js";
import { Parameters } from "../../../lib/action-controller/metal/strong-parameters.js";
import { TestCase } from "../../../lib/action-controller/test-case.js";
import type { CachingClassMethods } from "../../../lib/abstract-controller/caching.js";

class StructuredEventSubscribersController extends Base {
  static {
    this.rescueFrom(
      StandardError,
      block(async function (this: StructuredEventSubscribersController) {
        await this.head(500);
      }),
    );
  }

  async show() {
    await this.head(":ok");
  }

  async redirector() {
    await this.redirectTo("http://foo.bar/");
  }

  async dataSender() {
    await this.sendData("cool data", { filename: "file.txt" });
  }

  async fileSender() {
    await this.sendFile(File.expandPath("company.rb", FIXTURE_LOAD_PATH));
  }

  async filterableRedirector() {
    await this.redirectTo("http://secret.foo.bar/");
  }

  async unpermittedParameters() {
    this.params.permit("name");
    await this.render({ plain: "OK" });
  }

  async withFragmentCache() {
    await this.render({ inline: '<%= context.cache("foo", {}, () => { %>bar<% }) %>' });
  }

  async raiseError() {
    throw new StandardError("Something went wrong");
  }
}
Object.defineProperty(StructuredEventSubscribersController, "name", {
  value:
    "ActionController::StructuredEventSubscriberTest::Another::StructuredEventSubscribersController",
});

const Another = { name: "ActionController::StructuredEventSubscriberTest::Another" };
constSet(Another, "StructuredEventSubscribersController", StructuredEventSubscribersController);

class StructuredEventSubscriberTest extends TestCase {
  declare controller: StructuredEventSubscribersController;
  declare originalActionOnUnpermittedParameters: typeof Parameters.actionOnUnpermittedParameters;

  static {
    this.tests(StructuredEventSubscribersController);
    constSet(this, "Another", Another);
    constSet(ActionController, "StructuredEventSubscriberTest", this);
  }

  override setup(): void {
    this.originalActionOnUnpermittedParameters = Parameters.actionOnUnpermittedParameters;
    Parameters.actionOnUnpermittedParameters = "log";
  }

  override teardown(): void {
    Parameters.actionOnUnpermittedParameters = this.originalActionOnUnpermittedParameters;
  }
}

describe("StructuredEventSubscriberTest", () => {
  let tc: StructuredEventSubscriberTest;
  const controllerName = StructuredEventSubscribersController.name;

  beforeEach(async ({ task }) => {
    tc = new StructuredEventSubscriberTest(task.name);
    await tc.beforeSetup();
    tc.setup();
  });

  afterEach(() => {
    tc.teardown();
  });

  it("start processing", async () => {
    await assertEventReported(
      "action_controller.request_started",
      { payload: { controller: controllerName, action: "show", format: "HTML" } },
      () => tc.get("show"),
    );
  });

  it("start processing as json", async () => {
    await assertEventReported(
      "action_controller.request_started",
      { payload: { controller: controllerName, action: "show", format: "JSON" } },
      () => tc.get("show", { format: "json" }),
    );
  });

  it("start processing with parameters", async () => {
    await assertEventReported(
      "action_controller.request_started",
      { payload: { controller: controllerName, action: "show", params: { id: "10" } } },
      () => tc.get("show", { params: { id: "10" } }),
    );
  });

  it("process action", async () => {
    const event = await assertEventReported(
      "action_controller.request_completed",
      { payload: { controller: controllerName, action: "show", status: 200 } },
      () => tc.get("show"),
    );

    assert(rbObjIsKindOf((event!.payload as { durationMs: unknown }).durationMs, rbCNumeric));
  });

  it("redirect", async () => {
    await assertEventReported(
      "action_controller.redirected",
      { payload: { location: "http://foo.bar/" } },
      () => tc.get("redirector"),
    );
  });

  it("send data", async () => {
    const event = await assertEventReported(
      "action_controller.data_sent",
      { payload: { filename: "file.txt" } },
      () => tc.get("dataSender"),
    );

    assert(rbObjIsKindOf((event!.payload as { durationMs: unknown }).durationMs, rbCNumeric));
  });

  it("send file", async () => {
    const event = await assertEventReported(
      "action_controller.file_sent",
      { payload: { path: /company\.rb/ } },
      () => tc.get("fileSender"),
    );

    assert(rbObjIsKindOf((event!.payload as { durationMs: unknown }).durationMs, rbCNumeric));
  });

  it("unpermitted parameters", async () => {
    await withDebugEventReporting(() =>
      assertEventReported(
        "action_controller.unpermitted_parameters",
        {
          payload: {
            unpermittedKeys: ["age"],
            context: {
              params: {
                name: "John",
                age: "30",
                controller:
                  "action_controller/structured_event_subscriber_test/another/structured_event_subscribers",
                action: "unpermittedParameters",
              },
              controller: controllerName,
              action: "unpermittedParameters",
            },
          },
        },
        () => tc.post("unpermittedParameters", { params: { name: "John", age: 30 } }),
      ),
    );
  });

  it("rescue from callback", async () => {
    await assertEventReported(
      "action_controller.rescue_from_handled",
      {
        payload: { exceptionClass: "StandardError", exceptionMessage: "Something went wrong" },
      },
      () => tc.get("raiseError"),
    );
  });

  it("fragment cache", async () => {
    const caching = Base as unknown as CachingClassMethods;
    const originalEnableFragmentCacheLogging = caching.enableFragmentCacheLogging;
    caching.enableFragmentCacheLogging = true;
    const cachePath = Dir.mktmpdir(["tmp", "cache"]);
    try {
      tc.controller.cacheStore = [":file_store", cachePath];

      await assertEventReported(
        "action_controller.fragment_cache",
        { payload: { method: "read_fragment", key: "views/foo" } },
        () =>
          assertEventReported(
            "action_controller.fragment_cache",
            { payload: { method: "write_fragment", key: "views/foo" } },
            () => tc.get("withFragmentCache"),
          ),
      );
    } finally {
      caching.enableFragmentCacheLogging = originalEnableFragmentCacheLogging;
      FileUtils.rmRf(cachePath);
    }
  });
});
