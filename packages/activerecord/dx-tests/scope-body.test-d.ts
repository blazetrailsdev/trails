import { Base } from "@blazetrails/activerecord";
import { describe, it } from "vitest";

describe("scope", () => {
  it("takes a function or an object that answers call", () => {
    class Post extends Base {
      static {
        this.scope("recent", function (count) {
          return this.limit(count);
        });
        this.scope("titled", { call: (title) => Post.where({ title }) });

        // @ts-expect-error Ruby raises ArgumentError: The scope body needs to be callable.
        this.scope("broken", { limit: 1 });
      }
    }
    void Post;
  });
});
