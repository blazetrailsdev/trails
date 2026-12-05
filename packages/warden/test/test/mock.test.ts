import { include } from "@blazetrails/ruby-compat/include";
import { afterEach, describe, expect, it } from "vitest";
import { Helpers, Mock, Proxy, Warden } from "../../lib/index.js";
import { loadStrategies } from "../helpers/load-strategies.js";

class Example {}
include(Example, Helpers);
include(Example, Mock);

describe("Warden::Test::Mock", () => {
  afterEach(() => {
    Warden.testResetBang!();
  });

  it("should return a valid mocked warden", async () => {
    loadStrategies();
    const self = new Example() as unknown as typeof Helpers & Omit<typeof Mock, "Session">;
    const user = "A User";
    self.loginAs(user);

    expect((await self.warden()).constructor).toBe(Proxy);
    expect(await (await self.warden()).user()).toBe(user);
  });
});
