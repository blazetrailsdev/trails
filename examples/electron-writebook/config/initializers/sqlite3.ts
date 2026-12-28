import { onLoad } from "@blazetrails/activesupport";
import { SQLite3Adapter } from "@blazetrails/activerecord/connection-adapters/sqlite3-adapter.js";
import { prepend, rbCallSuper, rbFSleep, rtest } from "@blazetrails/ruby-compat";

const SQLite3Configuration = {
  async configureConnection(this: SQLite3Adapter): Promise<void> {
    await rbCallSuper(this, SQLite3Configuration.configureConnection);

    const config = this["_config"];
    if (rtest(config.retries)) {
      const klass = this.constructor as typeof SQLite3Adapter;
      const retries = klass.typeCastConfigToInteger(config.retries) as number;
      (await this.rawConnection())!.busyHandler((count) => {
        const result = count <= retries;
        return result && rbFSleep(count * 0.001);
      });
    }
  },
};

onLoad("active_record", () => {
  prepend(SQLite3Adapter, SQLite3Configuration);
});
