import { application } from "./application";

const controllers = {
  "code-highlight": () => import("./code_highlight_controller"),
  "events-logger": () => import("./events_logger_controller"),
  "file-acceptance": () => import("./file_acceptance_controller"),
  history: () => import("./history_controller"),
  "lexxy-output": () => import("./lexxy_output_controller"),
  "unfurl-link": () => import("./unfurl_link_controller"),
};

for (const [name, load] of Object.entries(controllers)) {
  load()
    .then((module) => application.register(name, module.default))
    .catch((error) => console.error(`Failed to register controller: ${name}`, error));
}
