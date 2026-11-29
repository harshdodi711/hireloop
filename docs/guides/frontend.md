# Frontend guide

The UI is a recruiter workspace. It only talks to the FastAPI backend; types come from the backend's OpenAPI schema.

## Run it

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:3000. The API URL comes from `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`). Put it in
`frontend/.env.local` if your backend runs elsewhere. The backend allows `http://localhost:3000` through `CORS_ORIGINS`.

After changing a backend request or response model, run `npm run gen:api`. A change that breaks the UI then fails `npm run typecheck`.

## The idea: always say where you are and what to do

A recruiter should never have to guess what the AI is doing. Every job page leads with two things:

1. A **step bar**: *Add resumes → Review criteria → AI scores candidates → Choose shortlist → Approve emails → Done*, with the
   current step highlighted and any step that needs a human marked "needs you".
2. A **next-step box** in plain words: what is happening, whether anything is needed from you, and one button.

Both come from one pure function, `src/lib/journey.ts`, which turns the run's phase into the steps and the sentence. It has unit tests
because this is the text that tells a person where they are.

## Screens

| Screen | Route | What it does |
| --- | --- | --- |
| Dashboard | `/` | What is waiting on you, key numbers across jobs, where candidates are, recent jobs |
| Jobs | `/jobs` | All jobs with status, what each is waiting for, and scoring progress |
| New job | `/jobs/new` | Title, description, drag-and-drop PDF resumes |
| Job | `/jobs/{id}` | Five tabs, below |
| Approvals | `/approvals` | Every decision waiting on you, across all jobs |
| Analytics | `/analytics` | Cost by job, and the latest quality checks (accuracy, fairness, resistance to tricks) |

**Job tabs**

- **Overview:** the next-step box, key numbers (candidates, scored, need review, cost) and the latest activity.
- **Candidates:** a ranked list on the left (match shown as *Strong / Good / Partial / Weak match*), the selected candidate on the right: overall match,
  *Why this score* (each criterion with its quote), the **Resume** with every cited quote highlighted in place, GitHub, and interview questions.
- **Approvals:** edit the criteria, adjust the shortlist, edit and approve each email. AI proposals are dashed and labelled; your decisions become solid "You approved" stamps.
- **Activity:** what the AI did step by step (including the quote check and GitHub), and a plain-language log.
- **Costs:** tokens and estimated cost by step and by candidate.

Opening a candidate from the Approvals tab shows them in a slide-over, so you keep your place while deciding. From anywhere else it opens in the Candidates tab.

## Words

Technical terms are replaced with plain ones, and the few that remain have an (i) hint:

| Backend term | Shown as |
| --- | --- |
| rubric | criteria |
| weight | importance |
| must-have | required |
| screening / critic | scoring / quote check |
| needs_review | Needs review: "the AI could not score this resume reliably" |
| stage `screening` | Scored |

## Hide names

A switch in the top bar. Off by default, so you can tell who is who. Turn it on and candidates show as *Candidate 01, 02…*, the way the scoring
models see them, so you can judge on the work alone. The email review always shows the name, because the email is addressed to them.
Names are never sent to a model either way.

## Live updates

`GET /jobs/{id}/events` is a server-sent-events stream. The server sends a snapshot only when something changed; the client refetches the
affected queries and updates the step bar, next-step box and lists. If the connection drops, the browser reconnects by itself and the page shows "Reconnecting".

## Design system

Tokens live in `src/app/globals.css` as CSS variables (light and dark). Colour carries meaning:

| Colour | Means |
| --- | --- |
| Indigo (`primary`, `ai`) | Something the AI produced or proposes. A person has not decided yet. |
| Green (`success`) | Done, or a decision a person made |
| Amber (`warning`) | Needs you, or needs attention: a gap, an override, a retry |
| Red (`destructive`) | Failed or rejected |

Rules: one accent, 1px borders instead of shadows, small radii, numbers in a tabular mono font, no decorative charts (every bar shows real counts),
and motion only where state changes (step bar, progress bars, expandable evidence) and none when the OS asks for reduced motion.

Reusable pieces live in `src/components/hl/`: `Stepper`, `NextStep`, `StatStrip`/`Stat`, `StageBar`, `Hint`, status and match chips, score bar,
AI and decision labels, confirm dialog, page layout. Feature code lives in `src/features/`. There is one component for each job: for example the
candidate view is a single `CandidatePanel` used both inline and in the slide-over.

## Tests

`npm run test` covers the logic that is easy to get wrong without a browser: the journey text and steps, deriving workflow steps from the run snapshot,
matching cited quotes inside resume text, and rubric validation.
