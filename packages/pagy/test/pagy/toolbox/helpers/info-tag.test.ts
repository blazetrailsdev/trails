import { describe, expect, it } from "vitest";

import { useTestCase } from "../../../helpers/models.js";
import { NumericStubPagy } from "../../../helpers/stub.js";

describe("Pagy#info_tag", () => {
  useTestCase();

  class PagyClass extends NumericStubPagy {}

  it("renders no_count message when count is nil", () => {
    const pagy = new PagyClass({ count: null, page: 3, last: 10 });
    const html = pagy.infoTag();

    expect(html).toBe('<span class="pagy info">Page 3 of 10</span>');
  });

  it("renders no_items message when count is 0", () => {
    const pagy = new PagyClass({ count: 0 });
    const html = pagy.infoTag();

    expect(html).toBe('<span class="pagy info">No items found</span>');
  });

  it("renders single_page message when showing all items", () => {
    const pagy = new PagyClass({ count: 5, in: 5 });
    const html = pagy.infoTag();

    expect(html).toBe('<span class="pagy info">Displaying 5 items</span>');
  });

  it("renders multiple_pages message when paginated", () => {
    const pagy = new PagyClass({ count: 100, in: 20, from: 1, to: 20 });
    const html = pagy.infoTag();

    expect(html).toBe('<span class="pagy info">Displaying items 1-20 of 100 in total</span>');
  });

  it("accepts custom item_name", () => {
    const pagy = new PagyClass({ count: 0 });
    const html = pagy.infoTag({ itemName: "products" });

    expect(html).toBe('<span class="pagy info">No products found</span>');
  });

  it("accepts optional id", () => {
    const pagy = new PagyClass({ count: 0 });
    const html = pagy.infoTag({ id: "my-info" });

    expect(html).toMatch(/id="my-info"/);
  });
});
