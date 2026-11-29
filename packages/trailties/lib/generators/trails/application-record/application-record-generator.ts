import "../../../constants.trails-application-record-application-record-generator.generated.js";
import { Base } from "../../base.js";

type DescHost = { desc(description?: string | null): Promise<string | null> | string | null };

export class ApplicationRecordGenerator extends Base {
  static override async desc(description: string | null = null): Promise<string | null> {
    const host = this as unknown as { ormGenerator(): Promise<DescHost> };
    return await (await host.ormGenerator()).desc(description);
  }
}

Object.defineProperty(ApplicationRecordGenerator, "name", {
  value: "Trails::Generators::ApplicationRecordGenerator",
});
ApplicationRecordGenerator.hookFor("orm", { required: true, desc: "ORM to be invoked" });
