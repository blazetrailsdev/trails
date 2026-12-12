import { hashAref } from "@blazetrails/ruby-compat/hash";
import { rbFSend, TopLevel } from "@blazetrails/ruby-compat/object";
import {
  assert,
  assertEmpty,
  assertEqual,
  assertKindOf,
  assertNil,
  assertPredicate,
} from "@blazetrails/activesupport/testing/assertions";
import { MockRequest, Response as RackResponseObject } from "@blazetrails/rack";
import type { RackResponse as RackTriplet } from "@blazetrails/rack";
import { include, constSet } from "@blazetrails/ruby-compat/include";
import type { Included } from "@blazetrails/ruby-compat/include";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { beforeEach, describe, it } from "vitest";
import { Metal } from "../../../../lib/action-controller/metal.js";
import { Head } from "../../../../lib/action-controller/metal/head.js";
import { TestCase } from "../../../../lib/action-controller/test-case.js";
import { Request } from "../../../../lib/action-dispatch/http/request.js";
import "../../../support/abstract-unit.js";

class BareController extends Metal {
  async index(): Promise<void> {
    await this.setResponseBody("Hello world");
  }

  assignResponseArray(): void {
    this.response = [
      200,
      { "content-type": "text/html" },
      ["Hello world"],
    ] as unknown as RackTriplet;
  }

  assignResponseObject(): void {
    this.response = new RackResponseObject("Hello world", 200, { "content-type": "text/html" });
  }

  async assignResponseBodyProc(): Promise<void> {
    await this.setResponseBody((stream: { close(): void }) => {
      stream.close();
    });
  }
}
Object.defineProperty(BareController, "name", { value: "BareMetalTest::BareController" });
constSet(TopLevel, "BareMetalTest", {});
constSet(constGet(Object, "BareMetalTest") as object, "BareController", BareController);

describe("BareTest", () => {
  it("response body is a Rack-compatible response", async () => {
    const [status, headers, body] = await (rbFSend(
      BareController.action("index"),
      "call",
      MockRequest.envFor("/"),
    ) as Promise<RackTriplet>);
    assertEqual(200, status);
    let string = "";

    for await (const part of body as AsyncIterable<unknown>) {
      assert(typeof part === "string", "Each part of the body must be a String");
      string += part;
    }

    assertKindOf(Object, headers, "Headers must be a Hash");
    assert(hashAref(headers, "content-type"), "Content-Type must exist");

    assertEqual("Hello world", string);
  });

  it("response_body value is wrapped in an array when the value is a String", async () => {
    const controller = new BareController();
    controller.setRequestBang(Request.empty());
    await controller.setResponseBang(await BareController.makeResponseBang(controller.request));
    await controller.index();

    assertPredicate(controller, (c) => c.performed);
    assertEqual(["Hello world"], controller.responseBody);
  });

  it("can assign response array as part of the controller execution", () => {
    const controller = new BareController();
    controller.setRequestBang(Request.empty());
    controller.assignResponseArray();

    assertPredicate(controller, (c) => c.performed);
    assertEqual(true, controller.responseBody);
    assertEqual(200, (controller.response as unknown as RackTriplet)[0]);
    assertEqual(
      "text/html",
      hashAref((controller.response as unknown as RackTriplet)[1], "content-type"),
    );
  });

  it("can assign response object as part of the controller execution", () => {
    const controller = new BareController();
    controller.setRequestBang(Request.empty());
    controller.assignResponseObject();

    assertPredicate(controller, (c) => c.performed);
    assertEqual(true, controller.responseBody);
    assertEqual(200, controller.response.status);
    assertEqual(
      "text/html",
      (controller.response as unknown as RackResponseObject).headers["content-type"],
    );
  });

  it("can assign response body streamable object as part of the controller execution", async () => {
    const controller = new BareController();
    controller.setRequestBang(Request.empty());
    await controller.setResponseBang(await BareController.makeResponseBang(controller.request));
    await controller.assignResponseBodyProc();

    assertPredicate(controller, (c) => c.performed);
    assert(typeof controller.responseBody === "function");
    assertEqual(200, controller.response.status);
    assertPredicate(controller.response.headers, (h) => h.isEmpty());
  });

  it("connect a request to controller instance without dispatch", () => {
    const env = {};
    const controller = new BareController();
    controller.setRequestBang(new Request(env));
    assert(controller.request);
  });
});

class BareEmptyController extends Metal {
  async index(): Promise<void> {
    await this.setResponseBody(null);
  }
}

describe("BareEmptyTest", () => {
  it("response body is nil", async () => {
    const controller = new BareEmptyController();
    controller.setRequestBang(Request.empty());
    await controller.setResponseBang(await BareController.makeResponseBang(controller.request));
    await controller.index();
    assertNil(controller.responseBody);
  });
});

class HeadController extends Metal {
  declare head: Included<typeof Head>["head"];

  async index(): Promise<void> {
    await this.head(":not_found");
  }

  async continue(): Promise<void> {
    this.contentType = "text/html";
    await this.head(100);
  }

  async switchingProtocols(): Promise<void> {
    this.contentType = "text/html";
    await this.head(101);
  }

  async processing(): Promise<void> {
    this.contentType = "text/html";
    await this.head(102);
  }

  async earlyHints(): Promise<void> {
    this.contentType = "text/html";
    await this.head(103);
  }

  async noContent(): Promise<void> {
    this.contentType = "text/html";
    await this.head(204);
  }

  async resetContent(): Promise<void> {
    this.contentType = "text/html";
    await this.head(205);
  }

  async notModified(): Promise<void> {
    this.contentType = "text/html";
    await this.head(304);
  }
}
include(HeadController, Head);

async function body(rackResponse: RackTriplet): Promise<string> {
  const buf: unknown[] = [];
  for await (const x of rackResponse[2] as AsyncIterable<unknown>) buf.push(x);
  return buf.join("");
}

describe("HeadTest", () => {
  it("head works on its own", async () => {
    const status = (
      await (rbFSend(
        HeadController.action("index"),
        "call",
        MockRequest.envFor("/"),
      ) as Promise<RackTriplet>)
    )[0];
    assertEqual(404, status);
  });

  it("head :continue (100) does not return a content-type header", async () => {
    const headers = (
      await (rbFSend(
        HeadController.action("continue"),
        "call",
        MockRequest.envFor("/"),
      ) as Promise<RackTriplet>)
    )[1];
    assertNil(hashAref(headers, "content-type"));
    assertNil(hashAref(headers, "content-length"));
  });

  it("head :switching_protocols (101) does not return a content-type header", async () => {
    const headers = (
      await (rbFSend(
        HeadController.action("switchingProtocols"),
        "call",
        MockRequest.envFor("/"),
      ) as Promise<RackTriplet>)
    )[1];
    assertNil(hashAref(headers, "content-type"));
    assertNil(hashAref(headers, "content-length"));
  });

  it("head :processing (102) does not return a content-type header", async () => {
    const headers = (
      await (rbFSend(
        HeadController.action("processing"),
        "call",
        MockRequest.envFor("/"),
      ) as Promise<RackTriplet>)
    )[1];
    assertNil(hashAref(headers, "content-type"));
    assertNil(hashAref(headers, "content-length"));
  });

  it("head :early_hints (103) does not return a content-type header", async () => {
    const headers = (
      await (rbFSend(
        HeadController.action("earlyHints"),
        "call",
        MockRequest.envFor("/"),
      ) as Promise<RackTriplet>)
    )[1];
    assertNil(hashAref(headers, "content-type"));
    assertNil(hashAref(headers, "content-length"));
  });

  it("head :no_content (204) does not return a content-type header", async () => {
    const headers = (
      await (rbFSend(
        HeadController.action("noContent"),
        "call",
        MockRequest.envFor("/"),
      ) as Promise<RackTriplet>)
    )[1];
    assertNil(hashAref(headers, "content-type"));
    assertNil(hashAref(headers, "content-length"));
  });

  it("head :reset_content (205) does not return a content-type header", async () => {
    const headers = (
      await (rbFSend(
        HeadController.action("resetContent"),
        "call",
        MockRequest.envFor("/"),
      ) as Promise<RackTriplet>)
    )[1];
    assertNil(hashAref(headers, "content-type"));
    assertNil(hashAref(headers, "content-length"));
  });

  it("head :not_modified (304) does not return a content-type header", async () => {
    const headers = (
      await (rbFSend(
        HeadController.action("notModified"),
        "call",
        MockRequest.envFor("/"),
      ) as Promise<RackTriplet>)
    )[1];
    assertNil(hashAref(headers, "content-type"));
    assertNil(hashAref(headers, "content-length"));
  });

  it("head :no_content (204) does not return any content", async () => {
    const content = await body(
      await (rbFSend(
        HeadController.action("noContent"),
        "call",
        MockRequest.envFor("/"),
      ) as Promise<RackTriplet>),
    );
    assertEmpty(content);
  });

  it("head :reset_content (205) does not return any content", async () => {
    const content = await body(
      await (rbFSend(
        HeadController.action("resetContent"),
        "call",
        MockRequest.envFor("/"),
      ) as Promise<RackTriplet>),
    );
    assertEmpty(content);
  });

  it("head :not_modified (304) does not return any content", async () => {
    const content = await body(
      await (rbFSend(
        HeadController.action("notModified"),
        "call",
        MockRequest.envFor("/"),
      ) as Promise<RackTriplet>),
    );
    assertEmpty(content);
  });

  it("head :continue (100) does not return any content", async () => {
    const content = await body(
      await (rbFSend(
        HeadController.action("continue"),
        "call",
        MockRequest.envFor("/"),
      ) as Promise<RackTriplet>),
    );
    assertEmpty(content);
  });

  it("head :switching_protocols (101) does not return any content", async () => {
    const content = await body(
      await (rbFSend(
        HeadController.action("switchingProtocols"),
        "call",
        MockRequest.envFor("/"),
      ) as Promise<RackTriplet>),
    );
    assertEmpty(content);
  });

  it("head :processing (102) does not return any content", async () => {
    const content = await body(
      await (rbFSend(
        HeadController.action("processing"),
        "call",
        MockRequest.envFor("/"),
      ) as Promise<RackTriplet>),
    );
    assertEmpty(content);
  });
});

class BareControllerTest extends TestCase {}
Object.defineProperty(BareControllerTest, "name", { value: "BareMetalTest::BareControllerTest" });

describe("BareControllerTest", () => {
  let tc: BareControllerTest;

  beforeEach(async ({ task }) => {
    tc = new BareControllerTest(task.name);
    await tc.beforeSetup();
    tc.setup();
  });

  it("GET index", async () => {
    await tc.get("index");
    assertEqual("Hello world", tc.response.body);
  });
});
