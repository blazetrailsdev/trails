import { describe, it } from "vitest";

describe("Book", () => {
  it("validates the presence of its title", () => {});

  describe("behaves like sluggable", () => {
    it("has a slug", () => {});

    describe("#to_param", () => {
      it("is the slug of its title", () => {});
    });
  });

  describe("#publish", () => {
    describe("when the book has pages", () => {
      it("is published", () => {});
      it("publishes a draft book", () => {});

      describe("it should behave like a price", () => {
        it("is in EUR", () => {});
      });
    });

    describe("when the book is empty", () => {
      it.todo("is not published");
      it("is published", () => {});
    });
  });
});
