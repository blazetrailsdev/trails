import { Kaminari } from "./namespaces.js";

export function configure<T>(block: (config: Config) => T): T {
  return block(config());
}

export function config(): Config {
  return (Kaminari._config ??= new Config());
}

export class Config {
  defaultPerPage: number;
  maxPerPage: number | null;
  window: number;
  outerWindow: number;
  left: number;
  right: number;
  pageMethodName: string;
  maxPages: number | null;
  paramsOnFirstPage: boolean;
  private _paramName: string | (() => string);

  constructor() {
    this.defaultPerPage = 25;
    this.maxPerPage = null;
    this.window = 4;
    this.outerWindow = 0;
    this.left = 0;
    this.right = 0;
    this.pageMethodName = "page";
    this._paramName = "page";
    this.maxPages = null;
    this.paramsOnFirstPage = false;
  }

  get paramName(): string {
    return typeof this._paramName === "function" ? this._paramName() : this._paramName;
  }

  set paramName(paramName: string | (() => string)) {
    this._paramName = paramName;
  }
}

Object.assign(Kaminari, { configure, config });
