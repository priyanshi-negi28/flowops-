import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
await db.query("create table if not exists schema_migrations(name text primary key)");
for (const name of readdirSync("db").filter(f=>f.endsWith(".sql")).sort()) {
  if ((await db.query("select 1 from schema_migrations where name=$1",[name])).rowCount) continue;
  await db.query("begin");
  await db.query(readFileSync(`db/${name}`,"utf8"));
  await db.query("insert into schema_migrations values($1)",[name]);
  await db.query("commit");
  console.log("applied",name);
}
await db.end();
