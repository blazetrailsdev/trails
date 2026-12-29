import type { Preloaded } from "@blazetrails/activerecord";
import type { Book } from "../models/book.ts";
import { Reader } from "../models/reader.ts";
import type { Review } from "../models/review.ts";
import type { Shelving } from "../models/shelving.ts";
import { ApplicationController } from "./application-controller.ts";

export class ReadersController extends ApplicationController {
  declare readers: Reader[];
  declare reader: Reader;
  declare shelvings: Preloaded<Shelving, "book">[];
  declare reviews: (Review & { book: Preloaded<Book, "author"> })[];

  async index(): Promise<void> {
    this.readers = await Reader.order("name").toArray();
  }

  async show(): Promise<void> {
    this.reader = await Reader.find(this.params.expect("id"));
    this.shelvings = await this.reader.shelvings
      .includes("book")
      .order({ updated_at: "desc" })
      .toArray();
    this.reviews = await this.reader.reviews
      .includes({ book: "author" })
      .order({ created_at: "desc" })
      .toArray();
  }

  async new(): Promise<void> {
    this.reader = new Reader();
  }

  async create(): Promise<void> {
    this.reader = new Reader(this.params.expect({ reader: ["name", "bio"] }));
    if (await this.reader.save()) {
      await this.session.set("reader_id", this.reader.id);
      await this.redirectTo(this.reader, { notice: `Welcome, ${this.reader.name}!` });
    } else {
      await this.render("new", { status: ":unprocessable_content" });
    }
  }
}
