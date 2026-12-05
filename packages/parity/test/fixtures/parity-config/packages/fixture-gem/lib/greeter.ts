export class Greeter {
  private _name: string;

  constructor(name: string) {
    this._name = name;
  }

  greet(greeting: string = "Hello"): string {
    return `${greeting}, ${this._name}`;
  }
}
