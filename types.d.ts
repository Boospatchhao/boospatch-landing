// 서버 전용 네이티브 패키지 타입 선언 shim (serverExternalPackages)
// @types 미제공 패키지 — 앰비언트 모듈 + 네임스페이스 병합으로 빌드 타입체크 통과.

/* eslint-disable @typescript-eslint/no-explicit-any */
declare module "better-sqlite3" {
  const BetterSqlite3: any;
  namespace BetterSqlite3 {
    type Database = any;
    type Statement = any;
    type Options = any;
    type RunResult = any;
  }
  export = BetterSqlite3;
}

declare module "duckdb" {
  const DuckDB: any;
  namespace DuckDB {
    type Database = any;
    type Connection = any;
  }
  export = DuckDB;
}
