# Deploying

HireLoop is two deployables and one database: the API (Docker), the web app (Next.js) and Postgres with pgvector.
The setup below uses free tiers. Nothing here was run against a real hosting account when this was written, so treat
it as a checklist and report what differs.

## 1. Database: Neon

1. Create a project and a database. Copy the connection string.
2. Change the scheme to the driver the app expects and keep SSL on:

   ```text
   postgresql+psycopg://USER:PASSWORD@HOST/DB?sslmode=require
   ```

3. pgvector ships with Neon. The first migration runs `CREATE EXTENSION IF NOT EXISTS vector`.

The LangGraph checkpoint tables are created in the same database on first start.

## 2. API: Render (Docker web service)

| Setting | Value |
| --- | --- |
| Root directory | `backend` |
| Environment | Docker (uses `backend/Dockerfile`) |
| Start command | `sh -c "alembic upgrade head && python -m app.serve"` |
| Health check path | `/health` |

Environment variables: `DATABASE_URL` (from step 1), `OPENROUTER_API_KEY`, `MODEL_FAST`, `MODEL_STRONG`,
`CORS_ORIGINS` (your frontend URL, set after step 3), and optionally `GITHUB_TOKEN`, `EMAIL_PROVIDER`, `RESEND_API_KEY`,
`LANGFUSE_*`. Render supplies `PORT`; the app reads it.

Seed the demo data once with the Render shell: `hireloop seed`.

Free instances sleep when idle. A run that is in progress resumes from its checkpoint when the service wakes, and the
first request after sleep is slow, so warm the API before a demo.

## 3. Web: Vercel

| Setting | Value |
| --- | --- |
| Root directory | `frontend` |
| Framework | Next.js |
| Environment variable | `NEXT_PUBLIC_API_URL` = your Render URL (no trailing slash) |

`NEXT_PUBLIC_API_URL` is read at build time, so redeploy after changing it. Then add the Vercel URL to `CORS_ORIGINS` on
the API and redeploy the API.

## 4. Check it

1. Open the Vercel URL: the top bar should say **Connected**.
2. Create a job with a few of `data/samples/resumes`, press **Start screening**, approve the rubric.
3. Open the job's **Insights** tab to confirm cost is being recorded.

## Running everything in Docker locally

```powershell
docker compose up --build
```

API on http://localhost:8000, web on http://localhost:3000. The compose file builds the web image with
`NEXT_PUBLIC_API_URL=http://localhost:8000`.

## Before sharing a deployed URL

This version has **no login**: anyone with the URL can create jobs, run the pipeline and approve emails. Keep
`EMAIL_PROVIDER=log` (or `EMAIL_REDIRECT_TO` set) on any public deployment, and do not upload real candidates' resumes.
