type PromiseQuery = (options: object) => Promise<[unknown, unknown]>;

export function withCoreQuery<T extends object>(connection: T): T {
  const query = (connection as { query?: PromiseQuery }).query;
  if (typeof query !== "function") return connection;
  const core = ((connection as { connection?: object }).connection ??= {}) as Record<
    string,
    unknown
  >;
  core.query = (options: object, onResult: (this: object, e?: unknown) => void) => {
    const command = { _rows: [] as unknown[], _fields: [] as unknown[], _resultIndex: 0 };
    query.call(connection, options).then(
      ([rows, fields]) => {
        command._rows.push(rows);
        command._fields.push(fields);
        onResult.call(command, null);
      },
      (e: unknown) => onResult.call(command, e),
    );
    return command;
  };
  return connection;
}

type Execute = (options: object, values: unknown[]) => Promise<[unknown, unknown]>;

export function withCoreExecute(columns: object[], parameters: object[], execute: Execute) {
  return {
    columns,
    parameterCount: parameters.length,
    _connection: { addCommand: (command: { run(): void }) => command.run() },
    execute(
      this: { _connection: { addCommand(command: object): unknown } },
      values: unknown[],
      onResult: (e: unknown, rows?: unknown, fields?: unknown) => void,
    ) {
      const command = {
        _executeOptions: { values },
        run() {
          execute(command._executeOptions, values).then(
            ([rows, fields]) => onResult(null, rows, fields),
            (e: unknown) => onResult(e),
          );
        },
      };
      return this._connection.addCommand(command);
    },
  };
}
