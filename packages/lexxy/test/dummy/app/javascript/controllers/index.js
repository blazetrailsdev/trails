import { application } from "./application";

import CodeHighlightController from "./code_highlight_controller";
application.register("code-highlight", CodeHighlightController);

import EventsLoggerController from "./events_logger_controller";
application.register("events-logger", EventsLoggerController);

import FileAcceptanceController from "./file_acceptance_controller";
application.register("file-acceptance", FileAcceptanceController);

import HistoryController from "./history_controller";
application.register("history", HistoryController);

import UnfurlLinkController from "./unfurl_link_controller";
application.register("unfurl-link", UnfurlLinkController);
