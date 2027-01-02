import { rbFRequire } from "@blazetrails/ruby-compat/load";
import { ActiveRecord } from "../../lib/namespaces.js";

await rbFRequire(ActiveRecord.loadPath, "active_record/destroy_association_async_job");
