import "../../constants.postgresql-referential-integrity.generated.js";
import { ActiveRecordError, InvalidForeignKey } from "../../errors.js";

export interface ReferentialIntegrity {
  disableReferentialIntegrity(fn: () => Promise<unknown>): Promise<void>;
  checkAllForeignKeysValidBang(): Promise<void>;
}

interface ReferentialIntegrityHost {
  quoteTableName(name: unknown): string;
  execute(sql: string): Promise<unknown>;
  tables(): Promise<string[]>;
  transaction(fn: () => Promise<void>, options: { requiresNew: boolean }): Promise<unknown>;
}

export async function disableReferentialIntegrity(
  this: ReferentialIntegrityHost,
  fn: () => Promise<unknown>,
): Promise<void> {
  let originalException: Error | null = null;

  try {
    await this.transaction(
      async () => {
        await this.execute(
          (await this.tables())
            .map((name) => `ALTER TABLE ${this.quoteTableName(name)} DISABLE TRIGGER ALL`)
            .join(";"),
        );
      },
      { requiresNew: true },
    );
  } catch (e) {
    if (e instanceof ActiveRecordError) originalException = e;
    else throw e;
  }

  try {
    await fn();
  } catch (e) {
    if (e instanceof InvalidForeignKey) {
      console.warn(
        `WARNING: Trails was not able to disable referential integrity.\n\n` +
          `This is most likely caused due to missing permissions.\n` +
          `Trails needs superuser privileges to disable referential integrity.\n\n` +
          `    cause: ${originalException?.message ?? ""}\n`,
      );
    }
    throw e;
  }

  try {
    await this.transaction(
      async () => {
        await this.execute(
          (await this.tables())
            .map((name) => `ALTER TABLE ${this.quoteTableName(name)} ENABLE TRIGGER ALL`)
            .join(";"),
        );
      },
      { requiresNew: true },
    );
  } catch (e) {
    if (!(e instanceof ActiveRecordError)) throw e;
  }
}

export async function checkAllForeignKeysValidBang(this: ReferentialIntegrityHost): Promise<void> {
  await this.transaction(
    async () => {
      const sql = `
do $$
  declare r record;
BEGIN
FOR r IN (
  SELECT FORMAT(
    'UPDATE pg_catalog.pg_constraint SET convalidated=false WHERE conname = ''%1$I'' AND connamespace::regnamespace = ''%2$I''::regnamespace AND conrelid::regclass = ''%3$I''::regclass; ALTER TABLE %2$I.%3$I VALIDATE CONSTRAINT %1$I;',
    constraint_name,
    table_schema,
    table_name
  ) AS constraint_check
  FROM information_schema.table_constraints WHERE constraint_type = 'FOREIGN KEY'
)
  LOOP
    EXECUTE (r.constraint_check);
  END LOOP;
END;
$$;
`.trim();
      await this.execute(sql);
    },
    { requiresNew: true },
  );
}

export const ReferentialIntegrity = { disableReferentialIntegrity, checkAllForeignKeysValidBang };
