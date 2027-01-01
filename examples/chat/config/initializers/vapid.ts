import { Trails } from "@blazetrails/trailties";

const credentials = await Trails.application.credentials();
const { x } = Trails.application.config;

x.vapid.privateKey = Object.hasOwn(process.env, "VAPID_PRIVATE_KEY")
  ? process.env.VAPID_PRIVATE_KEY!
  : (credentials.dig("vapid", "private_key") as string | null);
x.vapid.publicKey = Object.hasOwn(process.env, "VAPID_PUBLIC_KEY")
  ? process.env.VAPID_PUBLIC_KEY!
  : (credentials.dig("vapid", "public_key") as string | null);
