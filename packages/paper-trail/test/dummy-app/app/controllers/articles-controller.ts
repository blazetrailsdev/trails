import type { Parameters } from "@blazetrails/actionpack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Article } from "../models/article.js";
import { ApplicationController } from "./application-controller.js";

export class ArticlesController extends ApplicationController {
  static {
    constSet(TopLevel, "ArticlesController", this);
  }

  article: Article | null = null;

  async create(): Promise<void> {
    this.article = await Article.create(this.articleParams());
    await this.head(":ok");
  }

  override currentUser(): unknown {
    return "foobar";
  }

  protected articleParams(): Record<string, unknown> {
    return (this.params.require("article") as Parameters).permitBang() as never;
  }
}
