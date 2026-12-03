import { Book } from "../models/book.ts";
import { Shelving } from "../models/shelving.ts";
import { ApplicationController } from "./application-controller.ts";

export class ShelvingsController extends ApplicationController {
  static {
    this.beforeAction(":_setBook");
  }

  declare book: Book;

  async create(): Promise<void> {
    if (this.currentReader == null) {
      await this.redirectTo(this.book, {
        notice: "Pick a reader to shelve books.",
        status: ":see_other",
      });
      return;
    }
    const shelving = await Shelving.findOrInitializeBy({
      reader_id: this.currentReader.id,
      book_id: this.book.id,
    });
    shelving.shelf = String(this.params.expect("shelf"));
    const notice = (await shelving.save())
      ? `Shelved as “${shelving.shelfName()}”.`
      : shelving.errors.fullMessages.join(", ");
    await this.redirectTo(this.book, { notice, status: ":see_other" });
  }

  async destroy(): Promise<void> {
    const shelving = await this.book.shelvings
      .where({ reader_id: this.currentReader?.id })
      .find(this.params.expect("id"));
    await shelving.destroy();
    await this.redirectTo(this.book, {
      notice: "Removed from your shelves.",
      status: ":see_other",
    });
  }

  private async _setBook(): Promise<void> {
    this.book = await Book.find(this.params.expect("book_id"));
  }
}
