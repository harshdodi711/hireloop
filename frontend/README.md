# HireLoop frontend

Next.js (App Router) + TypeScript + Tailwind + shadcn/ui (Base UI) + TanStack Query + Motion.
Architecture, setup and deployment: see the [root README](../README.md).

```powershell
npm install
npm run dev        # http://localhost:3000 (API at NEXT_PUBLIC_API_URL, default http://localhost:8000)
npm run test       # vitest: workflow steps, quote highlighting, rubric validation
npm run typecheck
npm run gen:api    # regenerate src/lib/api/schema.d.ts from the backend's OpenAPI schema
```

> This project uses a recent Next.js with `cacheComponents` enabled. Read `AGENTS.md` and the docs in
> `node_modules/next/dist/docs/` before changing routing or data-fetching code.
