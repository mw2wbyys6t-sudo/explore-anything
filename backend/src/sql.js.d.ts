declare module 'sql.js' {
  interface SqlJsConfig {
    locateFile?: (file: string) => string;
  }
  interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | Uint8Array) => SqlJsDatabase;
  }
  interface SqlJsStatement {
    bind(values?: unknown[]): boolean;
    step(): boolean;
    getAsObject(): Record<string, unknown>;
    free(): boolean;
  }
  interface SqlJsDatabase {
    exec(sql: string): Array<{ columns: string[]; values: unknown[][] }>;
    prepare(sql: string): SqlJsStatement;
    run(sql: string, params?: unknown[]): SqlJsDatabase;
    getRowsModified(): number;
    export(): Uint8Array;
    close(): void;
  }
  export default function initSqlJs(config?: SqlJsConfig): Promise<SqlJsStatic>;
  export type { SqlJsDatabase, SqlJsStatement, SqlJsStatic };
}
