import { defineParityConfig } from "@blazetrails/app-parity";

export default defineParityConfig({
  name: "writebook",
  rails: { root: "../../vendor/writebook/v1.2.9" },
  port: { root: "." },
  levels: {
    models: {
      macros: {
        has_markdown: ["strict_loading"],
        positioned_within: ["association", "filter"],
      },
    },
    controllers: {
      filters: ["allow_unauthenticated_access", "require_unauthenticated_access", "rate_limit"],
    },
  },
});
