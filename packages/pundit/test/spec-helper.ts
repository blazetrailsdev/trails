import "../lib/pundit.js";
import "../lib/rspec.js";
import "./support/policies.js";
import "./support/models.js";

export function double(
  name: string | null = null,
  attributes: Record<string, unknown> = {},
): Double & Record<string, unknown> {
  return Object.assign(new Double(name), attributes);
}

class Double {
  readonly #name: string | null;

  constructor(name: string | null) {
    this.#name = name;
  }

  inspect(): string {
    return this.#name === null
      ? "#<Double (anonymous)>"
      : `#<Double ${JSON.stringify(this.#name)}>`;
  }

  toString(): string {
    return this.inspect();
  }
}
