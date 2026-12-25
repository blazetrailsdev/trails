import { Base } from "@blazetrails/activerecord";
import { SQLiteDatabaseTasks } from "@blazetrails/activerecord/tasks/sqlite-database-tasks.js";
import { IMAGE_TABLES } from "./app-image.ts";

export class ImageDatabaseTasks extends SQLiteDatabaseTasks {
  override async create(): ReturnType<SQLiteDatabaseTasks["create"]> {
    await this.establishConnection();
    return this.connection();
  }

  override async drop(): Promise<void> {
    const connection = await Base.connectionPool().leaseConnection();
    const views = (await connection.views()).filter((view) => !IMAGE_TABLES.includes(view));
    const tables = (await connection.tables()).filter((table) => !IMAGE_TABLES.includes(table));
    await connection.disableReferentialIntegrity(async () => {
      for (const view of views)
        await connection.execute(`DROP VIEW ${connection.quoteTableName(view)}`);
      for (const table of tables) await connection.dropTable(table);
    });
  }
}
