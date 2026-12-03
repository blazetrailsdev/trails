import { RecordInvalid } from "../../../../../../../activerecord/lib/validations.js";

interface Problem {
  error: string;
}

export class ApplicationController {
  declare static rescueFrom: (...args: unknown[]) => void;
  declare render: <J>(options: { json?: J; status?: string | number }) => void;

  static {
    this.rescueFrom(RecordInvalid, { with: "renderUnprocessable" });
  }

  renderUnprocessable(): void {
    const problem: Problem = { error: "invalid" };
    this.render({ json: problem, status: ":unprocessable_content" });
  }
}
