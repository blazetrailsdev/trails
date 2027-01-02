import { Time } from "../../../../../../../date/lib/time.js";

interface Kind {
  a: number;
}

export class Foreign {
  at = Time.now();
  kind: Kind = { a: 1 };
}

interface Leaf {
  name: string;
}

export interface Timed {
  at: Time;
  child: Timed | Leaf;
}

export interface Plain {
  child: Plain | Leaf;
}

export interface Box<T> {
  value: T;
  format?: (value: T) => string;
}

export declare namespace Scoped {
  export {};

  interface Hidden {
    h: number;
  }

  export interface Deep {
    z: number;
  }

  export interface Inner {
    at: Time;
    deep: Deep;
    hidden: Hidden;
  }
}
