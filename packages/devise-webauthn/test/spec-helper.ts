import { boot } from "./support/boot.js";

await boot(() => import("./internal/config/environment.js"));
