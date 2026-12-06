"""The structured job rubric HR builds at intake (`JobRequisitionRubric`), and pure logic on it.

The same model is what the intake copilot fills in, what the wizard edits and what is locked
on deploy. Fields have no defaults so providers' structured-output modes accept the schema.

- `normalise` repairs what a model gets wrong (weights not summing to 100, missing built-ins).
- `validate` is the deterministic pre-flight check run before a rubric is locked.
- `compile_criteria` turns the rubric into the flat criteria the screener and ranker use.
"""

import re
from collections.abc import Iterable
from typing import Any, Literal

from pydantic import BaseModel, Field

Seniority = Literal[
    "intern", "junior", "mid", "senior", "staff", "principal", "lead", "manager", "director"
]
WorkModel = Literal["remote", "hybrid", "onsite"]
MissingInfo = Literal["clarify", "penalize"]

# Knockouts every rubric carries, enabled or not, so the wizard always shows the same toggles.
BUILTIN_KNOCKOUTS: dict[str, str] = {
    "work_authorization": "Work authorization",
    "min_experience": "Minimum experience",
    "credentials": "Mandatory credentials / licenses",
}
# Scalar fields the AI can mark as inferred (not stated by HR or the JD).
SUGGESTABLE = frozenset(
    {
        "role.title",
        "role.seniority",
        "role.experience",
        "role.work_model",
        "role.locations",
        "role.max_notice_days",
        "role.compensation",
        "weights",
        "controls.shortlist_size",
        "controls.min_score",
        "controls.missing_info",
    }
)
FIRST_DRAFT_DEFAULTS = (
    "weights",
    "controls.shortlist_size",
    "controls.min_score",
    "controls.missing_info",
)
VERSION = "v1.0"


class RoleBasics(BaseModel):
    title: str
    seniority: Seniority
    summary: str = Field(description="Two or three sentences on what the role does")
    experience_min: int = Field(description="Minimum years of relevant experience")
    experience_max: int | None = Field(description="Maximum years, or null for no upper limit")
    work_model: WorkModel
    hybrid_days: int | None = Field(description="Office days per week when hybrid, else null")
    locations: list[str] = Field(description="Allowed cities or regions")
    max_notice_days: int | None = Field(description="Longest acceptable notice period, or null")
    compensation: str = Field(description="Compensation band as written, or empty")


class Knockout(BaseModel):
    id: str = Field(description="work_authorization, min_experience, credentials, or custom-<slug>")
    label: str
    rule: str = Field(description="The pass/fail rule in plain English")
    enabled: bool
    custom: bool
    inferred: bool = Field(description="True if you assumed it rather than read it")


class Skill(BaseModel):
    name: str
    equivalents: list[str] = Field(description="Other names that count as the same skill")
    verification_criteria: str = Field(
        description="What counts as real, hands-on use rather than a keyword mention"
    )
    inferred: bool


class CustomCriterion(BaseModel):
    name: str
    weight: int = Field(description="Percent of the total score")
    verification_criteria: str
    inferred: bool


class Flag(BaseModel):
    label: str
    detail: str
    inferred: bool


class CategoryWeights(BaseModel):
    technical: int = Field(description="Percent for technical skills")
    domain: int = Field(description="Percent for domain experience")
    impact: int = Field(description="Percent for impact and scope")


class Controls(BaseModel):
    shortlist_size: int
    min_score: int = Field(description="Minimum overall score, 0-100, to be suggested")
    blind_redaction: bool
    missing_info: MissingInfo


class JobRequisitionRubric(BaseModel):
    role: RoleBasics
    knockouts: list[Knockout]
    weights: CategoryWeights
    must_have: list[Skill]
    nice_to_have: list[Skill]
    custom_criteria: list[CustomCriterion]
    green_flags: list[Flag]
    red_flags: list[Flag]
    controls: Controls
    suggested: list[str] = Field(description="Scalar fields you inferred, e.g. role.seniority")


class Issue(BaseModel):
    code: Literal["weights", "criteria", "experience", "locations", "title"]
    tab: int = Field(description="Wizard tab (1-4) where the problem is fixed")
    message: str


# ---------- weights ----------


def total_weight(r: JobRequisitionRubric) -> int:
    w = r.weights
    return w.technical + w.domain + w.impact + sum(c.weight for c in r.custom_criteria)


def _largest_remainder(values: list[float], total: int) -> list[int]:
    """Round floats to ints that add up exactly to `total`."""
    floors = [int(v) for v in values]
    rest = total - sum(floors)
    order = sorted(range(len(values)), key=lambda i: values[i] - floors[i], reverse=True)
    for i in order[: max(0, rest)]:
        floors[i] += 1
    return floors


def rebalance(r: JobRequisitionRubric) -> JobRequisitionRubric:
    """Make category + custom weights sum to exactly 100, keeping their proportions.

    Custom criteria keep their weight when they fit; the three categories absorb the rest.
    """
    r = r.model_copy(deep=True)
    for c in r.custom_criteria:
        c.weight = _clamp(c.weight, 0, 100)
    w = r.weights
    cats = [max(0, w.technical), max(0, w.domain), max(0, w.impact)]
    custom = sum(c.weight for c in r.custom_criteria)
    if sum(cats) + custom == 100:
        w.technical, w.domain, w.impact = cats
        return r
    if custom > 100:
        shares = [c.weight * 100 / custom for c in r.custom_criteria]
        custom_scaled = _largest_remainder(shares, 100)
        for c, v in zip(r.custom_criteria, custom_scaled, strict=True):
            c.weight = v
        w.technical = w.domain = w.impact = 0
        return r
    room = 100 - custom
    base = cats if sum(cats) > 0 else [50, 25, 25]
    scaled = _largest_remainder([v * room / sum(base) for v in base], room)
    w.technical, w.domain, w.impact = scaled
    return r


# ---------- normalise model output ----------


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:40] or "rule"


def _dedupe[T: BaseModel](items: Iterable[T], key: str) -> list[T]:
    seen: set[str] = set()
    out: list[T] = []
    for item in items:
        k = str(getattr(item, key)).strip().lower()
        if k and k not in seen:
            seen.add(k)
            out.append(item)
    return out


def _clamp(value: int, low: int, high: int) -> int:
    return max(low, min(high, value))


def normalise(
    r: JobRequisitionRubric, previous: JobRequisitionRubric | None = None
) -> JobRequisitionRubric:
    """Repair a rubric from the model: weights, built-in knockouts, bounds, duplicates.

    With `previous`, anything HR already confirmed (not inferred there) stays confirmed: the
    model may not quietly put a `Suggested` pill back on it.
    """
    r = r.model_copy(deep=True)
    role = r.role
    role.experience_min = _clamp(role.experience_min, 0, 40)
    if role.experience_max is not None:
        role.experience_max = _clamp(role.experience_max, 0, 50)
    if role.work_model != "hybrid":
        role.hybrid_days = None
    role.locations = [loc.strip() for loc in role.locations if loc.strip()]
    if role.max_notice_days is not None:
        role.max_notice_days = _clamp(role.max_notice_days, 0, 365)

    knockouts = _dedupe(r.knockouts, "id")
    present = {k.id for k in knockouts}
    for kid, label in BUILTIN_KNOCKOUTS.items():
        if kid not in present:
            knockouts.append(
                Knockout(id=kid, label=label, rule="", enabled=False, custom=False, inferred=True)
            )
    for k in knockouts:
        if k.id in BUILTIN_KNOCKOUTS:
            k.custom = False
        else:
            k.custom = True
            if not k.id.startswith("custom-"):
                k.id = f"custom-{_slug(k.label or k.rule)}"
    order = list(BUILTIN_KNOCKOUTS)
    r.knockouts = sorted(
        knockouts, key=lambda k: order.index(k.id) if k.id in order else len(order)
    )

    r.must_have = _dedupe(r.must_have, "name")
    must = {s.name.strip().lower() for s in r.must_have}
    r.nice_to_have = [s for s in _dedupe(r.nice_to_have, "name") if s.name.lower() not in must]
    r.custom_criteria = _dedupe(r.custom_criteria, "name")
    r.green_flags = _dedupe(r.green_flags, "label")
    r.red_flags = _dedupe(r.red_flags, "label")

    c = r.controls
    c.shortlist_size = _clamp(c.shortlist_size, 1, 50)
    c.min_score = _clamp(c.min_score, 0, 100)

    suggested = {s for s in r.suggested if s in SUGGESTABLE}
    if previous is not None:
        suggested = _keep_confirmed(r, previous, suggested)
    r.suggested = sorted(suggested)
    return rebalance(r)


def _scalar_values(r: JobRequisitionRubric) -> dict[str, Any]:
    role = r.role
    return {
        "role.title": role.title,
        "role.seniority": role.seniority,
        "role.experience": (role.experience_min, role.experience_max),
        "role.work_model": (role.work_model, role.hybrid_days),
        "role.locations": role.locations,
        "role.max_notice_days": role.max_notice_days,
        "role.compensation": role.compensation,
        "weights": r.weights.model_dump(),
        "controls.shortlist_size": r.controls.shortlist_size,
        "controls.min_score": r.controls.min_score,
        "controls.missing_info": r.controls.missing_info,
    }


def _keep_confirmed(
    r: JobRequisitionRubric, previous: JobRequisitionRubric, suggested: set[str]
) -> set[str]:
    """A field HR confirmed stays confirmed unless the model actually changed its value."""
    before, after = _scalar_values(previous), _scalar_values(r)
    prev_suggested = set(previous.suggested)
    keep = {s for s in suggested if s in prev_suggested or before.get(s) != after.get(s)}

    def carry(new: list[Any], old: list[Any], key: str) -> None:
        confirmed = {str(getattr(o, key)).lower() for o in old if not o.inferred}
        for item in new:
            if str(getattr(item, key)).lower() in confirmed:
                item.inferred = False

    carry(r.must_have, previous.must_have, "name")
    carry(r.nice_to_have, previous.nice_to_have, "name")
    carry(r.custom_criteria, previous.custom_criteria, "name")
    carry(r.green_flags, previous.green_flags, "label")
    carry(r.red_flags, previous.red_flags, "label")
    carry(r.knockouts, previous.knockouts, "id")
    return keep


def changed_sections(before: JobRequisitionRubric | None, after: JobRequisitionRubric) -> list[str]:
    """Top-level sections whose content differs, so the UI can highlight what the AI touched."""
    if before is None:
        return [k for k in JobRequisitionRubric.model_fields if k != "suggested"]
    b, a = before.model_dump(), after.model_dump()
    return [k for k in a if k != "suggested" and a[k] != b[k]]


# ---------- pre-flight validation ----------


def validate(r: JobRequisitionRubric) -> list[Issue]:
    """The three deploy checks (plus a title). Empty list = safe to lock."""
    issues: list[Issue] = []
    if len(r.role.title.strip()) < 2:
        issues.append(Issue(code="title", tab=1, message="Give the role a job title."))
    total = total_weight(r)
    negative = any(v < 0 for v in (r.weights.technical, r.weights.domain, r.weights.impact)) or any(
        c.weight < 0 for c in r.custom_criteria
    )
    if total != 100 or negative:
        issues.append(
            Issue(
                code="weights",
                tab=3,
                message=f"Category and custom weights add up to {total}%; they must total 100%.",
            )
        )
    defined = [s for s in r.must_have if s.verification_criteria.strip()] + [
        c for c in r.custom_criteria if c.verification_criteria.strip()
    ]
    if not defined:
        issues.append(
            Issue(
                code="criteria",
                tab=3,
                message="Define what counts as real proof for at least one must-have skill or "
                "custom criterion.",
            )
        )
    role = r.role
    if role.experience_max is not None and role.experience_min > role.experience_max:
        issues.append(
            Issue(
                code="experience",
                tab=1,
                message=f"Minimum experience ({role.experience_min} yrs) is above the maximum "
                f"({role.experience_max} yrs).",
            )
        )
    if role.work_model in ("hybrid", "onsite") and not role.locations:
        issues.append(
            Issue(
                code="locations",
                tab=1,
                message=f"A {role.work_model} role needs at least one allowed location.",
            )
        )
    return issues


# ---------- compile for screening ----------

KNOCKOUT_SCORING = {
    "clarify": "Pass/fail: score 5 if the resume clearly meets it, 0 if it clearly does not, "
    "2 if the resume is silent (write 'Not stated: ask the candidate').",
    "penalize": "Pass/fail: score 5 if the resume clearly meets it, otherwise 0.",
}
MISSING_NOTE = {
    "clarify": "If the resume says nothing about this, score 0 and write 'Not mentioned: ask the "
    "candidate' in the rationale.",
    "penalize": "If the resume says nothing about this, score 0.",
}


def _w(pct: float) -> float:
    """Percent (0-100) to the 0-10 criterion weight scale the ranker uses."""
    return round(pct / 10, 3)


def _knockout_rule(k: Knockout, r: JobRequisitionRubric) -> str:
    if k.id == "min_experience" and not k.rule.strip():
        return f"At least {r.role.experience_min} years of relevant professional experience."
    return k.rule.strip()


def _skill_text(s: Skill) -> str:
    parts = [s.name]
    if s.equivalents:
        parts.append(f"(also accept: {', '.join(s.equivalents)})")
    text = " ".join(parts) + "."
    if s.verification_criteria.strip():
        text += f" Real evidence: {s.verification_criteria.strip()}"
    return text


def compile_criteria(r: JobRequisitionRubric) -> list[dict[str, Any]]:
    """Flatten the rubric into `[{name, description, weight, must_have}]` for screening.

    Knockouts become weight-0 must-haves (pass/fail gates that never move the score).
    Technical weight is shared between skills, must-haves counting double.
    """
    note = MISSING_NOTE[r.controls.missing_info]
    out: list[dict[str, Any]] = []

    for k in r.knockouts:
        rule = _knockout_rule(k, r)
        if k.enabled and rule:
            out.append(
                {
                    "name": f"Knockout: {k.label}",
                    "description": f"{rule} {KNOCKOUT_SCORING[r.controls.missing_info]}",
                    "weight": 0.0,
                    "must_have": True,
                }
            )

    tech = r.weights.technical
    shares = 2 * len(r.must_have) + len(r.nice_to_have)
    if tech > 0 and shares == 0:
        out.append(
            {
                "name": "Technical skills",
                "description": f"Hands-on technical depth for: {r.role.summary} {note}",
                "weight": _w(tech),
                "must_have": False,
            }
        )
    for s in r.must_have:
        out.append(
            {
                "name": s.name,
                "description": f"{_skill_text(s)} {note}",
                "weight": _w(tech * 2 / shares) if shares else 0.0,
                "must_have": True,
            }
        )
    for s in r.nice_to_have:
        out.append(
            {
                "name": s.name,
                "description": f"Nice to have. {_skill_text(s)} {note}",
                "weight": _w(tech / shares) if shares else 0.0,
                "must_have": False,
            }
        )

    if r.weights.domain > 0:
        out.append(
            {
                "name": "Domain experience",
                "description": f"Experience in the same problem space as this role: "
                f"{r.role.summary} {note}",
                "weight": _w(r.weights.domain),
                "must_have": False,
            }
        )
    if r.weights.impact > 0:
        desc = (
            f"Ownership, scale and measurable outcomes expected of a {r.role.seniority} "
            f"{r.role.title}."
        )
        if r.green_flags:
            desc += " Score higher for: " + "; ".join(
                f"{f.label} ({f.detail})" if f.detail else f.label for f in r.green_flags
            )
            desc += "."
        if r.red_flags:
            desc += " Score lower for: " + "; ".join(
                f"{f.label} ({f.detail})" if f.detail else f.label for f in r.red_flags
            )
            desc += "."
        out.append(
            {
                "name": "Impact and scope",
                "description": f"{desc} {note}",
                "weight": _w(r.weights.impact),
                "must_have": False,
            }
        )
    for c in r.custom_criteria:
        if c.weight > 0:
            out.append(
                {
                    "name": c.name,
                    "description": f"{c.verification_criteria.strip()} {note}".strip(),
                    "weight": _w(c.weight),
                    "must_have": False,
                }
            )

    # Screening matches scores to criteria by name, so names must be unique.
    seen: dict[str, int] = {}
    for row in out:
        key = row["name"].lower()
        if key in seen:
            seen[key] += 1
            row["name"] = f"{row['name']} ({seen[key]})"
        else:
            seen[key] = 1
    return out


def to_markdown(r: JobRequisitionRubric) -> str:
    """A readable job description generated from the rubric (when HR gave no JD text)."""
    role = r.role
    exp = (
        f"{role.experience_min}+ years"
        if role.experience_max is None
        else (f"{role.experience_min}-{role.experience_max} years")
    )
    where = role.work_model.capitalize()
    if role.locations:
        where += f" ({', '.join(role.locations)})"
    lines = [
        f"# {role.title}",
        "",
        role.summary,
        "",
        f"- Seniority: {role.seniority}",
        f"- Experience: {exp}",
        f"- Work model: {where}",
    ]
    if role.max_notice_days is not None:
        lines.append(f"- Notice period: up to {role.max_notice_days} days")
    if role.compensation:
        lines.append(f"- Compensation: {role.compensation}")
    if r.must_have:
        lines += ["", "## Required", *[f"- {s.name}" for s in r.must_have]]
    if r.nice_to_have:
        lines += ["", "## Nice to have", *[f"- {s.name}" for s in r.nice_to_have]]
    return "\n".join(lines)


def from_legacy(title: str, criteria: list[dict[str, Any]]) -> JobRequisitionRubric:
    """Turn an old flat rubric into a structured one, so any past job can be cloned."""
    total = sum(float(c.get("weight", 0)) for c in criteria) or 1.0
    weights = _largest_remainder([float(c.get("weight", 0)) * 100 / total for c in criteria], 100)
    return normalise(
        JobRequisitionRubric(
            role=RoleBasics(
                title=title,
                seniority="mid",
                summary="",
                experience_min=0,
                experience_max=None,
                work_model="remote",
                hybrid_days=None,
                locations=[],
                max_notice_days=None,
                compensation="",
            ),
            knockouts=[],
            weights=CategoryWeights(technical=0, domain=0, impact=0),
            must_have=[],
            nice_to_have=[],
            custom_criteria=[
                CustomCriterion(
                    name=str(c["name"]),
                    weight=w,
                    verification_criteria=str(c.get("description", "")),
                    inferred=False,
                )
                for c, w in zip(criteria, weights, strict=True)
            ],
            green_flags=[],
            red_flags=[],
            controls=Controls(
                shortlist_size=5, min_score=60, blind_redaction=True, missing_info="clarify"
            ),
            suggested=["role.seniority", "role.experience", "role.work_model"],
        )
    )
