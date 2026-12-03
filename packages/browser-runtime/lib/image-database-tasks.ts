import { Base } from "@blazetrails/activerecord";
import { SQLiteDatabaseTasks } from "@blazetrails/activerecord/tasks/sqlite-database-tasks.js";
import { IMAGE_TABLES } from "./app-image.ts";

export class ImageDatabaseTasks extends SQLiteDatabaseTasks {
  override async drop(): Promise<void> {
    const connection = await Base.connectionPool().leaseConnection();
    const tables = (await connection.selectValues(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'",
    )) as string[];
    await connection.disableReferentialIntegrity(async () => {
      for (const table of tables) {
        if (!IMAGE_TABLES.includes(table)) await connection.dropTable(table);
      }
    });
  }
}
