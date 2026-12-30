import { describe, expectTypeOf, it } from "vitest";
import { Base } from "@blazetrails/trailties/generators";

class Quiet extends Base {
  error(_message: string): void {}

  isNo(_statement: string): Promise<boolean> {
    return Promise.resolve(false);
  }
}

describe("Rails::Generators::Base", () => {
  it("lets a generator define a method of Thor::Shell", () => {
    expectTypeOf<Quiet["error"]>().returns.toBeVoid();
    expectTypeOf<Quiet["options"]["skipNamespace"]>().toEqualTypeOf<boolean | undefined>();
  });
});
