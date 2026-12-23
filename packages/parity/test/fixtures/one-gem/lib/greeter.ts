export class Greeter {
  private _name: string;

  constructor(name: string) {
    this._name = name;
  }

  greet(greeting: string = "Hello"): string {
    return this.shout(greeting);
  }

  shout(text: string): string {
    return `${text}, ${this._name}`;
  }
}
