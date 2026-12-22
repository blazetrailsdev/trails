import { Language } from "./language.js";
import { Region } from "./region.js";
import type { Subtag } from "./subtag.js";
import * as UN from "./un/region.js";

export class Tag {
  readonly language: Language | null;
  readonly region: Region | null;

  constructor(private readonly code: string) {
    this.language = Language.identify(code);
    this.region = Region.identify(code) ?? UN.Region.identify(code);
  }

  subtags(): Subtag[] {
    return [this.language, this.region].filter((x) => x != null);
  }

  isValid(): boolean {
    if (this.language == null) return false;
    return this.code.split("-").length === this.subtags().length;
  }
}
