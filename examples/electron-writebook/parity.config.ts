import { defineParityConfig } from "@blazetrails/app-parity";

export default defineParityConfig({
  name: "writebook",
  rails: { root: "../../vendor/writebook/v1.2.9" },
  port: { root: "." },
  surfaces: ["api", "tests"],
});
