export class JSON {
  static generate(data: unknown): string {
    return globalThis.JSON.stringify(data);
  }

  static parse(data: string): unknown {
    return globalThis.JSON.parse(data);
  }
}
