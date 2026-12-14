import { describe, expect, it } from "vitest";
import { stdlibFilesByTsFile, stdlibPrivates } from "../../lib/api-compare/stdlib-privates.js";

const SOURCE = `
module URI
  class Generic
    def self.build(args) = new(args)

    def set_user(v)
      v
    end
    protected :set_user, :set_host # not :set_port

    private def merge_path(base)
    end

    class << self
      private

      def split(uri)
      end
    end

    def to_s
    end

    private

    def replace!(other)
    end

    public

    def hash
    end
  end
end
`;

describe("stdlibPrivates", () => {
  it("reads each class's private and protected methods, whichever way they are marked", () => {
    const generic = stdlibPrivates(SOURCE, "uri/generic.rb").find((e) => e.fqn === "Generic")!;
    expect(generic.info.instanceMethods.map((m) => m.name)).toEqual([
      "set_user",
      "set_host",
      "merge_path",
      "replace!",
    ]);
    expect(generic.info.classMethods.map((m) => m.name)).toEqual(["split"]);
  });
});

describe("stdlibFilesByTsFile", () => {
  it("is empty for a package the Rails comparison scores", () => {
    expect(stdlibFilesByTsFile("activerecord").size).toBe(0);
  });
});
