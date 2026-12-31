import { boot } from "./support/boot.js";

await boot(() => import("./internal-api/config/environment.js"));
