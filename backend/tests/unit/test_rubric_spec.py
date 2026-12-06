from app.services import rubric_spec as spec


def _rubric(**over: object) -> spec.JobRequisitionRubric:
    base = dict(
        role=spec.RoleBasics(
            title="Backend Engineer",
            seniority="senior",
            summary="Builds services.",
            experience_min=3,
            experience_max=8,
            work_model="remote",
            hybrid_days=None,
            locations=[],
            max_notice_days=None,
            compensation="",
        ),
        knockouts=[],
        weights=spec.CategoryWeights(technical=60, domain=20, impact=20),
        must_have=[
            spec.Skill(name="Kafka", equivalents=[], verification_criteria="ran it", inferred=False)
        ],
        nice_to_have=[],
        custom_criteria=[],
        green_flags=[],
        red_flags=[],
        controls=spec.Controls(
            shortlist_size=5, min_score=60, blind_redaction=True, missing_info="clarify"
        ),
        suggested=[],
    )
    base.update(over)
    return spec.JobRequisitionRubric(**base)  # type: ignore[arg-type]


def test_normalise_rebalances_to_100_and_adds_builtin_knockouts() -> None:
    r = _rubric(weights=spec.CategoryWeights(technical=10, domain=10, impact=10))
    out = spec.normalise(r)
    assert spec.total_weight(out) == 100
    assert [k.id for k in out.knockouts] == list(spec.BUILTIN_KNOCKOUTS)


def test_normalise_clamps_and_dedupes() -> None:
    r = _rubric()
    r.role.experience_min = 99
    r.controls.shortlist_size = 0
    r.must_have.append(
        spec.Skill(name="kafka", equivalents=[], verification_criteria="", inferred=True)
    )
    out = spec.normalise(r)
    assert out.role.experience_min == 40
    assert out.controls.shortlist_size == 1
    assert len(out.must_have) == 1


def test_validate_flags_bad_weights_and_missing_location() -> None:
    r = _rubric(weights=spec.CategoryWeights(technical=10, domain=10, impact=10))
    r.role.work_model = "onsite"
    codes = {i.code for i in spec.validate(r)}
    assert codes == {"weights", "locations"}
    assert spec.validate(spec.normalise(_rubric())) == []


def test_compile_criteria_weights_and_unique_names() -> None:
    r = spec.normalise(_rubric())
    rows = spec.compile_criteria(r)
    assert sum(row["weight"] for row in rows) == 10  # 100% on the 0-10 scale
    assert len({row["name"].lower() for row in rows}) == len(rows)
    assert next(row for row in rows if row["name"] == "Kafka")["must_have"] is True


def test_from_legacy_round_trips_weights() -> None:
    r = spec.from_legacy("Eng", [{"name": "A", "weight": 3}, {"name": "B", "weight": 1}])
    assert [c.weight for c in r.custom_criteria] == [75, 25]
    assert spec.validate(r)[0].code != "weights"
