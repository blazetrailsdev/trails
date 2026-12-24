import type { Message } from "@blazetrails/mail";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { DeliveryMethod as LetterOpenerDeliveryMethod } from "../delivery-method.js";
import { CommandNotFoundError } from "../launchy.js";

const LAUNCHY_DRY_RUN = new Mutex();

export class DeliveryMethod extends LetterOpenerDeliveryMethod {
  /** @inventedArm synchronize — PERMANENT */
  override async deliverBang(mail: Message): Promise<unknown> {
    return LAUNCHY_DRY_RUN.synchronize(async () => {
      const original = ENV.LAUNCHY_DRY_RUN ?? null;
      try {
        setEnv("LAUNCHY_DRY_RUN", "true");

        return await super.deliverBang(mail);
      } catch (error) {
        if (!(error instanceof CommandNotFoundError)) throw error;
        return null;
      } finally {
        setEnv("LAUNCHY_DRY_RUN", original);
      }
    });
  }
}
