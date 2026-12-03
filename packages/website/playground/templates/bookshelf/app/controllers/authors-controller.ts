import { Author } from "../models/author.ts";
import { ApplicationController } from "./application-controller.ts";

export class AuthorsController extends ApplicationController {
  declare authors: Author[];
  declare author: Author;

  async index(): Promise<void> {
    this.authors = await Author.order("name").toArray();
  }

  async show(): Promise<void> {
    this.author = await Author.find(this.params.expect("id"));
  }
}
