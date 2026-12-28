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
    config: {
      exclude: [
        { setting: "assume_ssl", reason: "Electron loads the app over http://127.0.0.1" },
        { setting: "force_ssl", reason: "Electron loads the app over http://127.0.0.1" },
        {
          setting: "active_job.queue_adapter",
          reason: "Resque needs Redis and a worker process, and the packaged app has neither",
        },
      ],
    },
  },
});
