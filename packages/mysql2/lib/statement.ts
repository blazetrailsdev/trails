import { rbScanArgs } from "@blazetrails/ruby-compat/keyword-splat";
import {
  bind,
  type Client,
  type Field,
  type Mysql2Result,
  type Native,
  type QueryOptions,
  type StreamCommand,
} from "./client.js";
import { Error as Mysql2Error } from "./error.js";
import { mysql2SetLocalInfile } from "./infile.js";
import { Mysql2 } from "./mysql2.js";
import type { Result } from "./result.js";

declare module "./mysql2.js" {
  interface Mysql2Namespace {
    Statement: typeof Statement;
  }
}

type OnResult = (e: unknown, rows: Native[0], fields: Native[1]) => void;
type ExecuteCommand = StreamCommand & {
  _executeOptions: object;
  _streamFactory?: unknown;
  timeout?: unknown;
};
type NpmStatement = {
  columns: { name: string }[];
  parameterCount: number;
  _connection: { addCommand(command: ExecuteCommand): ExecuteCommand };
  close(): unknown;
  execute(values: unknown[], onResult?: OnResult): ExecuteCommand;
};

export class Statement {
  affectedRows = 0;
  lastId = 0;
  /** @internal */
  closed = false;

  constructor(
    private client: Client,
    private sql: string,
    private stmt: { statement: NpmStatement },
  ) {}

  get paramCount(): number {
    return this.stmt.statement.parameterCount;
  }

  get fieldCount(): number {
    return this.stmt.statement.columns.length;
  }

  get fields(): string[] | null {
    const fields = this.stmt.statement.columns;
    if (fields.length === 0) return null;
    return fields.map((field) => field.name);
  }

  private nogvlStmtExecute(
    options: Record<string, unknown>,
    args: unknown[],
    onResult?: OnResult,
    onCommand?: (command: StreamCommand) => void,
  ): void {
    const statement = this.stmt.statement;
    const _connection: NpmStatement["_connection"] = {
      addCommand(command) {
        command.timeout = options.timeout;
        command._streamFactory = mysql2SetLocalInfile();
        command._executeOptions = { ...options, ...command._executeOptions };
        onCommand?.(command);
        return statement._connection.addCommand(command);
      },
    };
    statement.execute.call(
      Object.create(statement, { _connection: { value: _connection } }) as NpmStatement,
      args.map(bind),
      onResult,
    );
  }

  execute(...args: unknown[]): Promise<Mysql2Result | null> {
    return this._execute(args);
  }

  /** @internal */
  private async _execute(argv: unknown[]): Promise<Mysql2Result | null> {
    if (this.closed) throw new Mysql2Error("Invalid statement handle");
    const [args, kwargs] = rbScanArgs<QueryOptions>(argv);
    if (args.length !== this.paramCount) {
      throw new Mysql2Error(
        `Bind parameter count (${this.paramCount}) doesn't match number of arguments (${args.length})`,
      );
    }
    const currentQueryOptions = { ...this.client.queryOptions, ...kwargs };
    const options = {
      ...this.client.options(this.sql, currentQueryOptions),
      supportBigNumbers: true,
      bigNumberStrings: true,
      typeCast: (field: Field, next: () => unknown) => {
        switch (field.type) {
          case "DATE":
          case "NEWDATE":
          case "DATETIME":
          case "TIMESTAMP":
          case "TIME":
            return field.buffer();
          case "JSON":
            return field.string("utf8");
          default:
            return next();
        }
      },
    };
    if (currentQueryOptions.stream === true) {
      const result = await new Promise<Awaited<ReturnType<Client["useResult"]>>>(
        (resolve, reject) => {
          this.nogvlStmtExecute(options, args, undefined, (command) => {
            this.client.useResult(command, currentQueryOptions).then(resolve, reject);
          });
        },
      );
      if (result) (result as unknown as Result).stmtWrapper = this;
      return result as unknown as Mysql2Result | null;
    }
    const native = await new Promise<Native>((resolve, reject) => {
      this.nogvlStmtExecute(options, args, (e, rows, fields) =>
        e != null ? reject(e) : resolve([rows, fields]),
      );
    }).catch((e: unknown) => this.client.raiseMysql2Error(e));
    const result = this.client.mysqlResultToObj(native, currentQueryOptions);
    this.lastId = (native[0] as { insertId?: number }).insertId ?? 0;
    if (result) (result as Result).stmtWrapper = this;
    this.affectedRows = result?.size ?? this.client.affectedRows;
    return result;
  }

  close(): void {
    this.closed = true;
    try {
      this.stmt.statement.close();
    } catch {
      return;
    }
  }
}

Mysql2.Statement = Statement;
