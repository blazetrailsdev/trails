/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging */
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

export class Fielded {
  token = (): string => "mod";
}

export class Named2 extends Named {
  title(): string {
    return "mod";
  }
}

export const Mixed = {
  Constant: () => "constant",
  data: 1,
  greet(): string {
    return "mod";
  },
};

export const Arrowed = {
  foo: (): string => "mod",
};

export interface Later {
  extra(): string;
}
export class Later {
  later(): string {
    return "mod";
  }
}

export interface ArrowRoot {
  foo: () => string;
}
export class ArrowRoot {}
