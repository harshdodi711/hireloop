# Frontend guide

The UI is a recruiter workspace: a job's board, the live agent workflow, and an approvals center.
It only talks to the FastAPI backend; types come from the backend's OpenAPI schema.

## Run it

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:3000. The API URL comes from `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`). Put it in
`frontend/.env.local` if your backend runs elsewhere. The backend allows `http://localhost:3000` through CORS.

After changing a backend request or response model, run `npm run gen:api`. A change that breaks the UI then fails `npm run typecheck`.

## Screens

| Screen | Route | What it does |
| --- | --- | --- |
| Jobs | `/` | All jobs with status and scoring progress |
| New job | `/jobs/new` | Title, description, drag-and-drop PDF resumes |
| Job | `/jobs/{id}` | Tabs: **Board**, **Workflow**, **Approvals**; evidence drawer opens with `?c=<candidate id>` |

- **Board:** candidates move across *Waiting → Scored → Needs review → Shortlisted → Invited* as agents finish. Cards show score and rank; a shield marks a resume whose hidden text was removed.
- **Workflow:** the pipeline as steps (AI, You decide, Tool) with running / needs-you / done / failed / skipped states, the critic's retries, and a plain-language activity feed.
- **Approvals:** the rubric editor, shortlist review and email review. Every AI proposal has a dashed border and an AI label; every decision you make becomes a solid "You approved" stamp in the history.
- **Evidence drawer:** per-criterion score with rationale and the verbatim quote; **Show in resume** jumps to the redacted resume with every cited quote highlighted in place; GitHub profile; interview questions.

## Blind view

On by default (top bar). Candidates are shown as *Candidate 01, 02…*, which is what the scoring models saw. Turn it off to see names. The email review always shows the name, because the email is addressed to them. Names are never sent to a model either way.

## Live updates

`GET /jobs/{id}/events` is a server-sent-events stream. The server sends a snapshot only when something changed; the client refetches the affected queries and updates the workflow view. If the connection drops, the browser reconnects by itself and the page shows "Reconnecting".

## Design system

Tokens live in `src/app/globals.css` as CSS variables (light and dark). Colour carries meaning:

| Colour | Means |
| --- | --- |
| Indigo (`primary`, `ai`) | Something the AI produced or proposes. A person has not decided yet. |
| Green (`success`) | Done, or a decision a person made |
| Amber (`warning`) | Needs attention: a gap, an override, a retry |
| Red (`destructive`) | Failed or rejected |

Rules: one accent, 1px borders instead of shadows, small radii, numbers in a tabular mono font, motion only where state changes (board cards, step status, progress bars, expandable evidence) and none when the OS asks for reduced motion.

Reusable pieces live in `src/components/hl/` (status badges, score bar, AI/decision labels, confirm dialog, page layout). Feature code lives in `src/features/`.

## Tests

`npm run test` covers the logic that is easy to get wrong without a browser: deriving workflow steps from the run snapshot, matching cited quotes inside resume text, and rubric validation.
