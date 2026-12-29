export class Greeter {
  constructor(private _name: string) {}

  greet(greeting: string = "Hello"): string {
    return this.shout(this.tidy(greeting));
  }

  /** @missingRailsRaise TypeError — PERMANENT */
  shout(text: string): string {
    if (text === "erb") throw new TypeError("no tse greeting");
    if (text === "") throw new TypeError("set one with `Greeter.setup((c) => {})`");

    return `${text}, ${this._name}`;
  }

  protected tidy(text: string): string {
    return text.trim();
  }

  protected methodMissing(name: string, ...args: unknown[]): unknown {
    return [name, args];
  }

  protected respondToMissing(_name: string, includePrivate: boolean = false): boolean {
    return includePrivate;
  }
}
