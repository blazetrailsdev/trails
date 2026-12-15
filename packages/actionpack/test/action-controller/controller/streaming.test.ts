import { beforeEach, describe, it } from "vitest";
import { assertEqual } from "@blazetrails/activesupport/testing/assertions";
import "../../support/abstract-unit.js";
import type { Buffer as ResponseBuffer } from "../../../lib/action-dispatch/http/response.js";
import { Base } from "../../../lib/action-controller/base.js";
import { TestCase } from "../../../lib/action-controller/test-case.js";

describe("StreamingResponseTest", () => {
  class TestController extends Base {
    static override controllerPath(): string {
      return "test";
    }

    async basicStream(): Promise<void> {
      for (const word of ["hello", "world"]) {
        await (this.response.stream as ResponseBuffer).write(word);
        await (this.response.stream as ResponseBuffer).write("\n");
      }
      (this.response.stream as ResponseBuffer).close();
    }
  }

  class StreamingResponseTest extends TestCase {
    static {
      this.tests(TestController);
    }
  }

  let tc: StreamingResponseTest;

  beforeEach(async ({ task }) => {
    tc = new StreamingResponseTest(task.name);
    await tc.beforeSetup();
  });

  it("write to stream", async () => {
    await tc.get("basicStream");
    assertEqual("hello\nworld\n", tc.response.body);
  });
});
