import { Book } from "../models/book.ts";
import { ApplicationController } from "./application-controller.ts";

export class ShelvingsController extends ApplicationController {
  static {
    this.beforeAction(":_requireReader");
    this.beforeAction(":_setBook");
  }

  declare book: Book;

  async create(): Promise<void> {
    const shelving = await this.currentReader!.shelvings.findOrInitializeBy({
      book_id: this.book.id,
    });
    shelving.shelf = this.params.expect("shelf") as typeof shelving.shelf;
    const notice = (await shelving.save())
      ? `Shelved as “${shelving.shelfName()}”.`
      : shelving.errors.fullMessages.join(", ");
    await this.redirectTo(this.book, { notice, status: ":see_other" });
  }

  async destroy(): Promise<void> {
    const shelving = await this.currentReader!.shelvings.find(this.params.expect("id"));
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
