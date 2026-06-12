---
name: Drizzle execute pattern
description: drizzle-orm/node-postgres db.execute() returns QueryResult not an array — must use .rows
---

With `drizzle-orm/node-postgres`, `db.execute(sql\`...\`)` returns a `QueryResult<T>` from the `pg` library, NOT a bare array.

**Rule:** Always access `.rows` to get results.

```typescript
// WRONG — TypeError: (intermediate value) is not iterable
const [row] = await db.execute<{ count: string }>(sql`SELECT COUNT(*) as count FROM table`);

// CORRECT
const result = await db.execute<{ count: string }>(sql`SELECT COUNT(*) as count FROM table`);
const row = result.rows[0];
const count = Number(row?.count ?? 0);
```

**Why:** `pg`'s `QueryResult` object has `.rows`, `.fields`, `.rowCount` — it is NOT array-like at the top level.

**How to apply:** Any time you write `db.execute()` in any route handler in this project, chain `.rows[0]` or `.rows.map(...)`.
