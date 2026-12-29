export class Greeter {
  constructor(private _name: string) {}

  greet(greeting: string = "Hello"): string {
    return this.shout(greeting);
  }

  /** @missingRailsRaise TypeError — PERMANENT */
  shout(text: string): string {
    if (text === "erb") throw new TypeError("no tse greeting");
    if (text === "") throw new TypeError("set one with `Greeter.setup((c) => {})`");

    return `${text}, ${this._name}`;
  }
}
