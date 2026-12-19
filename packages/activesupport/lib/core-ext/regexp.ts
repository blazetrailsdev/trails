export class Regexp {
  static isMultiline(self: RegExp): boolean {
    return self.dotAll;
  }
}
