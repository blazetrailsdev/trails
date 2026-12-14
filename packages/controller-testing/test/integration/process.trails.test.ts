import { describe, it } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { testCase } from "../test-helper.js";

describe("IntegrationTest with TemplateAssertions included", () => {
  const t = testCase(class ProcessTest extends IntegrationTest {});

  it("process reaches the session through methodMissing", async () => {
    await t().process("get", "/template-assertions/renderWithTemplate");
    t().assertTemplate(":hello-world");
  });
});
