export class Greeter {
  constructor(private _name: string) {}

  greet(greeting: string = "Hello"): string {
    return this.shout(greeting);
  }

  shout(text: string): string {
    return `${text}, ${this._name}`;
  }
}
