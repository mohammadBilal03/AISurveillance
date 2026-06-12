---
name: Orval collision fix
description: Never add a separate TypeScript schemas output to the Zod orval config — causes naming collisions
---

In `lib/api-spec/orval.config.ts`, the Zod output config must NOT include a separate `schemas` block like:

```typescript
// WRONG — causes naming collisions between generated TS types and Zod schemas
schemas: {
  path: "generated/types",
  type: "typescript",
}
```

**Why:** Orval's Zod mode already generates TypeScript types alongside the Zod schemas. Adding a second TypeScript output creates duplicate type names and import collisions that break `tsc`.

**Correct config shape (zod mode):**
```typescript
{
  output: {
    mode: "split",
    target: "src/generated/api.ts",
    client: "zod",
    override: { ...hooks }
  }
}
```

**How to apply:** If codegen ever breaks with "duplicate identifier" or "already exported", check that `schemas` was not re-added to the zod output config.
