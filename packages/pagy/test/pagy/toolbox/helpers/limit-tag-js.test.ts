import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Options } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { NumericStubPagy } from "../../../helpers/stub.js";

describe("Pagy#limit_tag_js", () => {
  useTestCase();

  class PagyClass extends NumericStubPagy {
    declare _options: Record<string, unknown>;

    constructor({ limit = 20, from = 1, options = {} } = {}) {
      super({ limit, from, options });
    }

    override composePageUrl(page: unknown, { limit = null }: Options = {}): string {
      return `URL(${String(page)},${String(limit ?? "")})`;
    }

    override dataPagyAttribute(...args: unknown[]): string {
      return `data-pagy="${args.join("|")}"`;
    }
  }

  const pagy = () => new PagyClass({ limit: 20, from: 1, options: { clientLimit: 100 } });

  it("raises OptionError if client_limit is missing", () => {
    const p = pagy();
    p._options.clientLimit = null;
    expect(() => p.limitTagJs()).toThrow(Pagy.OptionError);
  });

  it("renders the limit tag", () => {
    const html = pagy().limitTagJs();

    expect(html).toMatch(/<span class="pagy limit-tag-js"/);
    expect(html).toMatch(/data-pagy="ltj\|1\|URL\(P ,L \)\|P \|L "/);
    expect(html).toMatch(/<input name="limit" type="number" min="1" max="100" value="20"/);
    expect(html).toMatch(/style="padding: 0; text-align: center; width: 3rem;"/);
    expect(html).toMatch(/<label>Show <input.*> items per page<\/label>/);
  });

  it("accepts optional id", () => {
    const html = pagy().limitTagJs({ id: "test-id" });
    expect(html).toMatch(/<span id="test-id"/);
  });

  it("accepts custom item_name", () => {
    const html = pagy().limitTagJs({ itemName: "widgets" });
    expect(html).toMatch(/widgets per page/);
  });

  it("accepts client_limit override", () => {
    const html = pagy().limitTagJs({ clientLimit: 50 });
    expect(html).toMatch(/max="50"/);
  });
});
