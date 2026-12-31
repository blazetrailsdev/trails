import { Builder } from "@blazetrails/rack";
import { describe, it } from "vitest";

describe("Builder#run", () => {
  it("types the env of an app that answers call", () => {
    const builder = new Builder();
    builder.run({ call: (env) => [200, {}, [env.PATH_INFO]] });
    builder.run((env) => [200, {}, [env.PATH_INFO]]);
    builder.run(
      class {
        static call(env: Record<string, unknown>) {
          return [200, {}, [env.PATH_INFO]];
        }
      },
    );
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'call' for a Hash
    builder.run({ handle: () => [200, {}, []] });
  });
});
