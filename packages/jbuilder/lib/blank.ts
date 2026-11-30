export class Blank {
  equals(other: unknown): boolean {
    return this === other || other instanceof Blank;
  }

  isEmpty(): boolean {
    return true;
  }
}
