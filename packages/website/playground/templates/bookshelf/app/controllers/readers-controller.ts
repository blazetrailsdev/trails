import { Reader } from "../models/reader.ts";
import { ApplicationController } from "./application-controller.ts";

export class ReadersController extends ApplicationController {
  declare readers: Reader[];
  declare reader: Reader;

  async index(): Promise<void> {
    this.readers = await Reader.order("name").toArray();
  }

  async show(): Promise<void> {
    this.reader = await Reader.find(this.params.expect("id"));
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
