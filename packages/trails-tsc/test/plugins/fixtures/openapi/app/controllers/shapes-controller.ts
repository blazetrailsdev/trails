import { Time } from "../../../../../../../date/lib/time.js";
import { Errors } from "../../../../../../../activemodel/lib/errors.js";
import { Metadata } from "../models/metadata.js";

class Link {
  #url = "";

  asJson(): { url: string } {
    return { url: this.#url };
  }
}

interface Dictionary {
  [key: string]: Link;
}

type Tree = { at: Time; kids: Tree[] };

type Branch = { kids: Branch[] };

type Ring = Time | Ring[];

class Holder {
  meta = new Metadata();
}

class Row {
  at = Time.now();
  link = new Link();
}

declare const errors: Errors;
declare const links: Map<string, Link>;
declare const written: { [key: string]: Link };
declare const dictionary: Dictionary;
declare const pair: [Link, number];
declare const rest: [Time, ...Link[]];
declare const tree: Tree;
declare const branch: Branch;
declare const ring: Ring;
declare const branded: string & { __brand: "x" };
declare const metas: Map<string, Metadata>;

export class ShapesController {
  declare render: <J>(options: { json?: J; status?: string | number }) => void;

  errors(): void {
    this.render({ json: errors });
  }

  failure(): void {
    this.render({ json: { errors } });
  }

  links(): void {
    this.render({ json: { links } });
  }

  metas(): void {
    this.render({ json: metas });
  }

  written(): void {
    this.render({ json: written });
  }

  dictionary(): void {
    this.render({ json: dictionary });
  }

  pair(): void {
    this.render({ json: pair });
  }

  rest(): void {
    this.render({ json: rest });
  }

  tree(): void {
    this.render({ json: tree });
  }

  forest(): void {
    this.render({ json: { trees: [tree] } });
  }

  branch(): void {
    this.render({ json: branch });
  }

  ring(): void {
    this.render({ json: ring });
  }

  branded(): void {
    this.render({ json: branded });
  }

  holder(): void {
    this.render({ json: new Holder() });
  }

  row(): void {
    this.render({ json: { row: new Row() } });
  }
}
