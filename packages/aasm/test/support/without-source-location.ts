import { Method } from "@blazetrails/ruby-compat/method";
import { afterEach, beforeEach } from "vitest";

export function withoutSourceLocation(): void {
  const { sourceLocation } = Method.prototype;

  beforeEach(() => {
    delete (Method.prototype as Partial<Method>).sourceLocation;
  });

  afterEach(() => {
    Object.defineProperty(Method.prototype, "sourceLocation", {
      value: sourceLocation,
      writable: true,
      configurable: true,
    });
  });
}
