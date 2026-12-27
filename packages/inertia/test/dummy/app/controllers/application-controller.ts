import { ActionController } from "@blazetrails/actionpack";

export type UrlHelpers = Record<`${string}Path` | `${string}Url`, (...args: unknown[]) => string>;

export class ApplicationController extends ActionController.Base {
  controllerMethod(): string {
    return "controller_method value";
  }
}
