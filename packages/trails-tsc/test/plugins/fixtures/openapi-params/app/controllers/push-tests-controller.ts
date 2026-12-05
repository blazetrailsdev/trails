import type { Parameters } from "../../../../../../../actionpack/lib/action-controller/metal/strong-parameters.js";

declare const keys: string | null;
declare const problem: string | null;
declare const gone: boolean;
declare const upstream: number;
declare const input: string;
const raw = JSON.parse(input);

export class PushTestsController {
  declare render: <J>(options: { json?: J; status?: string | number }) => Promise<void>;
  declare params: Parameters<Record<"endpoint" | "p256dh" | "auth", string>>;

  async deliver(): Promise<void> {
    const [endpoint, p256dh, auth] = ["endpoint", "p256dh", "auth"].map((name) =>
      this.params.get(name),
    );
    if (keys === null) return this._answer(false, "no keys", 503);
    if (problem !== null) return this._answer(false, problem, 422);
    if (gone) return this._answer(false, "gone", 410);
    if (!endpoint || !p256dh || !auth) return this._answer(false, "upstream", 502);
    await this._answer(true, "sent");
  }

  async retry(): Promise<void> {
    if (gone) return this._answer(false, "gone", 410);
    if (raw) return this._answer(false, raw, 409);
    await this._answer(false, "upstream", upstream);
  }

  private async _answer(ok: boolean, message: string, status: number = 200): Promise<void> {
    await this.render({ json: { ok, message }, status });
  }
}
