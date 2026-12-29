export class Greeter {
  constructor(private _name: string) {}

  greet(greeting: string = "Hello"): string {
    return this.shout(this.tidy(greeting));
  }

  shout(text: string): string {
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
