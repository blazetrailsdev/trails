import { include, type Included } from "@blazetrails/activesupport";
import { ApplicationController } from "../application-controller.ts";
import { BookScoped } from "../concerns/book-scoped.ts";
import type { Book } from "../../models/book.ts";
import type { Leaf } from "../../models/leaf.ts";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface SearchesController extends Included<typeof BookScoped> {}

export class SearchesController extends ApplicationController {
  declare book: Book;
  declare leaves: Leaf[];

  static {
    this.allowUnauthenticatedAccess();

    include(this, BookScoped);
  }

  async create(): Promise<void> {
    const active = this.book.leaves.active();
    this.leaves = await active
      .search(this.params.get("search"))
      .favoringTitle()
      .limit(50)
      .toArray();
  }
}
