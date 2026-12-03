import { teapot } from "./teapot.js";
import { RecordInvalid } from "../../../../../../../activerecord/lib/validations.js";

class StandardError extends Error {}

interface Problem {
  error: string;
}

export class ApplicationController {
  declare static rescueFrom: (...args: unknown[]) => void;
  declare head: (status: string | number) => void;
  declare render: <J>(options: { json?: J; status?: string | number }) => void;

  static {
    this.rescueFrom(RecordInvalid, { with: "renderUnprocessable" });
    this.rescueFrom(StandardError, { with: teapot });
  }

  renderUnprocessable(): void {
    const problem: Problem = { error: "invalid" };
    this.render({ json: problem, status: ":unprocessable_content" });
  }
}
