import { ActiveJob } from "@blazetrails/activejob";
import { Autoload } from "@blazetrails/activesupport";
import { rbModName } from "@blazetrails/ruby-compat/object";
import type { MessageDelivery } from "./message-delivery.js";
import { Mail } from "@blazetrails/mail";
import { ActionMailer } from "./namespaces.js";

export async function deliverAllLater(
  this: typeof ActionMailer,
  ...deliveries: (MessageDelivery | MessageDelivery[] | Record<string, unknown>)[]
): Promise<null> {
  return await _deliverAllLater.call(this, "deliverNow", ...deliveries);
}

export async function deliverAllLaterBang(
  this: typeof ActionMailer,
  ...deliveries: (MessageDelivery | MessageDelivery[] | Record<string, unknown>)[]
): Promise<null> {
  return await _deliverAllLater.call(this, "deliverNowBang", ...deliveries);
}

export async function eagerLoadBang(this: typeof ActionMailer): Promise<void> {
  await Autoload.eagerLoadBang.call(this);

  await Mail.eagerAutoloadBang();

  for (const mailer of this.Base.descendants) {
    if (!mailer.isAbstract()) mailer.eagerLoadBang();
  }
}

/** @internal */
async function _deliverAllLater(
  this: typeof ActionMailer,
  deliveryMethod: string,
  ...argv: (MessageDelivery | MessageDelivery[] | Record<string, unknown>)[]
): Promise<null> {
  const last = argv.at(-1);
  const options =
    last != null && !Array.isArray(last) && !(last instanceof this.MessageDelivery)
      ? (argv.pop() as Record<string, unknown>)
      : {};
  let deliveries = argv as MessageDelivery[];
  if (Array.isArray(deliveries[0])) deliveries = deliveries[0];

  const jobs = deliveries.map((delivery) => {
    const mailerClass = delivery.mailerClass;
    const deliveryJob = mailerClass.deliveryJob;

    return new deliveryJob(rbModName(mailerClass), delivery.action, deliveryMethod, {
      params: delivery.params,
      args: delivery.args,
    }).set(options);
  });

  return await ActiveJob.performAllLater(jobs);
}

for (const [name, value] of Object.entries({ deliverAllLater, deliverAllLaterBang })) {
  Object.defineProperty(ActionMailer, name, { value, writable: true, configurable: true });
}

Object.defineProperty(ActionMailer, "eagerLoadBang", {
  value: eagerLoadBang,
  writable: true,
  configurable: true,
});
