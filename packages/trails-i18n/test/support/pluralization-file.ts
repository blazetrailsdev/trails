import { traversePath } from "./traverse-path.js";

export class PluralizationFile {
  constructor(private readonly filepath: string) {}

  async content(): Promise<Record<string, unknown>> {
    return { ...(await import(this.filepath)) };
  }

  async traversePath(...keys: string[]): Promise<unknown> {
    return traversePath(await this.content(), ...keys);
  }
}
