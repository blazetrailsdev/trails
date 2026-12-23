import { describe, expect, it } from "vitest";

export function aKeyValueFormatter(describedClass: new () => { call(data: never): string }): void {
  describe("a key value formatter", () => {
    const payload = () => ({
      custom: "data",
      status: 200,
      method: "GET",
      path: "/",
      controller: "welcome",
      action: "index",
    });

    const subject = () => new describedClass().call(payload() as never);

    it("includes the 'method' key/value", () => {
      expect(subject()).toContain("method=GET");
    });

    it("includes the 'path' key/value", () => {
      expect(subject()).toContain("path=/");
    });

    it("includes the 'status' key/value", () => {
      expect(subject()).toContain("status=200");
    });

    it("includes the 'custom' key/value", () => {
      expect(subject()).toContain("custom=data");
    });
  });
}
