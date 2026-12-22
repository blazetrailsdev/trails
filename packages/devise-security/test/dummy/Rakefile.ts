import { Trails } from "@blazetrails/trailties";
import "./config/application.js";

await Trails.application!.loadTasks();
