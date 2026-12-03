import { Genre } from "../models/genre.ts";
import { ApplicationController } from "./application-controller.ts";

export class GenresController extends ApplicationController {
  declare genres: Genre[];
  declare genre: Genre;

  async index(): Promise<void> {
    this.genres = await Genre.order("name").toArray();
  }

  async show(): Promise<void> {
    this.genre = await Genre.find(this.params.expect("id"));
  }
}
