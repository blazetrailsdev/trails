export const Greeter = {
  greet(): string {
    return "mod";
  },
};

export class Named {
  static readonly isClassModule = true;
  name(): string {
    return "mod";
  }
}

export class Tokened {
  token(): string {
    return "mod";
  }
}

export class Root {
  greet(): string {
    return "root";
  }
  get token(): string {
    return "root";
  }
}

export declare function include(klass: object, mod: object): void;
