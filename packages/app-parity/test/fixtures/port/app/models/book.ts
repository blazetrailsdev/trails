export class Book {
  static scope(_name: string, _body: () => unknown): void {}

  static {
    this.scope("published", () => []);
  }

  static slugFor(title: string): string {
    return title;
  }

  isPressable(): boolean {
    return true;
  }
}
