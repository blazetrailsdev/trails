import "./trails-helper.js";
import { describe, expect, it, vi } from "vitest";
import { EmberCli, TestFailureError } from "@blazetrails/ember-cli-trails";

describe("EmberCli", () => {
  describe(".any?", () => {
    it("delegates to the collection of applications", () => {
      stubApps({
        appWithFoo: { foo: true },
        appWithoutFoo: { foo: false },
      });

      const anyWithFoo = EmberCli.isAny((app) => (app as never as { foo: boolean }).foo);

      expect(anyWithFoo).toBe(true);
    });
  });

  describe(".test!", () => {
    it("runs every application's test suite", async () => {
      const passing = testApp({ name: "passing", passed: true });
      const alsoPassing = testApp({ name: "also-passing", passed: true });
      stubApps({ passing, alsoPassing });

      await EmberCli.testBang();

      expect(passing.test).toHaveBeenCalled();
      expect(alsoPassing.test).toHaveBeenCalled();
    });

    it("raises when an application's test suite fails", async () => {
      const failing = testApp({ name: "failing", passed: false });
      stubApps({ failing });

      const error = await EmberCli.testBang().catch((error: unknown) => error);

      expect(error).toBeInstanceOf(TestFailureError);
      expect((error as Error).message).toMatch(/"failing"/);
    });

    function testApp({ name, passed }: { name: string; passed: boolean }) {
      return { name, test: vi.fn(async () => passed) };
    }
  });

  function stubApps(applications: Record<string, object>): void {
    vi.spyOn(EmberCli, "apps").mockReturnValue(new Map(Object.entries(applications)) as never);
  }
});
