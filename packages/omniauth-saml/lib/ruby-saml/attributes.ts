/** @noRailsEquivalent PERMANENT */
export type AttributeValues = (string | null)[] | string | null;

/** @noRailsEquivalent PERMANENT */
export class Attributes {
  static singleValueCompatibility = true;

  readonly attributes: Record<string, AttributeValues>;

  constructor(attrs: Record<string, AttributeValues> = {}) {
    this.attributes = Object.assign(Object.create(null), attrs);
  }

  each(block: (name: string, values: AttributeValues) => void): void {
    for (const [name, values] of this) block(name, values);
  }

  *[Symbol.iterator](): Iterator<[string, AttributeValues]> {
    yield* Object.entries(this.attributes);
  }

  isInclude(name: string): boolean {
    return Object.hasOwn(this.attributes, name);
  }

  single(name: string): string | null {
    if (!this.isInclude(name)) return null;
    const values = this.attributes[name];
    return Array.isArray(values) ? (values[0] ?? null) : values;
  }

  multi(name: string): AttributeValues {
    return this.attributes[name] ?? null;
  }

  get(name: string): AttributeValues {
    return Attributes.singleValueCompatibility ? this.single(name) : this.multi(name);
  }

  all(): Record<string, AttributeValues> {
    return this.attributes;
  }

  set(name: string, values: AttributeValues): void {
    this.attributes[name] = values;
  }

  add(name: string, values: (string | null)[] = []): void {
    this.attributes[name] = [...(this.attributes[name] ?? []), ...values];
  }

  fetch(name: string | RegExp): AttributeValues {
    for (const attributeKey of Object.keys(this.attributes)) {
      if (name instanceof RegExp ? attributeKey.search(name) !== -1 : name === attributeKey) {
        return this.get(attributeKey);
      }
    }
    return null;
  }
}
