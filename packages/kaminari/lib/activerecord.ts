import { ActiveRecord } from "@blazetrails/activerecord";
import { include, onLoad } from "@blazetrails/activesupport";
import "./core.js";
import { ActiveRecordExtension } from "./activerecord/active-record-extension.js";
import "./activerecord/version.js";

onLoad("active_record", () => {
  include(ActiveRecord.Base, ActiveRecordExtension);
});
