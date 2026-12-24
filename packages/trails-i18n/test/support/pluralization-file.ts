import { content } from "./ruby-content.js";
import { traversePath } from "./traverse-path.js";

export class PluralizationFile {
  traversePath = traversePath;
  content = content;

  constructor(readonly filepath: string) {}
}
