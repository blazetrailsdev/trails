import {
  defineModule,
  delegate,
  extend,
  included,
  type SafeBuffer,
} from "@blazetrails/activesupport";
import { ModelName } from "@blazetrails/activemodel";
import type { Base } from "@blazetrails/activerecord";
import type { Book } from "./book.ts";
import type { Page } from "./page.ts";
import type { Picture } from "./picture.ts";
import type { Section } from "./section.ts";

export const TYPES = ["Page", "Section", "Picture"];

export interface Leafable extends Base {
  title: string | PromiseLike<string>;
  owningBook(): Promise<Book | null>;
  searchableContent(): Promise<string | SafeBuffer | null>;
  markable(): Promise<string | null>;
  leafableName(): string;
}

export const ClassMethods = {
  leafableName(this: typeof Base & { _leafableName?: string }): string {
    if (!Object.hasOwn(this, "_leafableName")) {
      this._leafableName = new ModelName(this).singular;
    }
    return this._leafableName!;
  },
};

export const Leafable = defineModule({
  [included](base: typeof Base): void {
    extend(base, ClassMethods);

    base.hasOne("leaf", { as: "leafable", inverseOf: "leafable", touch: true });
    base.hasOne("book", { through: "leaf" });
    base.hasOne("edit", { as: "leafable" });

    delegate.call(base.prototype, "title", { to: "leaf" });
  },

  async owningBook(this: Page | Section | Picture): Promise<Book | null> {
    return (await this.book) ?? (await (await (await this.edit)?.leaf)?.book) ?? null;
  },

  async searchableContent(this: Leafable): Promise<string | SafeBuffer | null> {
    return null;
  },

  leafableName(this: Leafable): string {
    return (this.constructor as unknown as { leafableName(): string }).leafableName();
  },
});
