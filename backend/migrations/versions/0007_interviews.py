"""AI interviews: one per candidate, with its messages and report

Revision ID: 0007
Revises: 0006

"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def _uuid(name: str, *args: object, **kw: object) -> sa.Column:
    return sa.Column(name, postgresql.UUID(as_uuid=True), *args, **kw)


def _time(name: str, **kw: object) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), **kw)


def upgrade() -> None:
    now = sa.text("now()")
    op.create_table(
        "interviews",
        _uuid("id", primary_key=True),
        _uuid("job_id", sa.ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False),
        _uuid(
            "candidate_id",
            sa.ForeignKey("candidates.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("token", sa.String(64), nullable=False, unique=True),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("questions", postgresql.JSONB(), nullable=False),
        _time("expires_at", nullable=False),
        _time("started_at"),
        _time("finished_at"),
        sa.Column("report", postgresql.JSONB()),
        sa.Column("report_error", sa.Text()),
        _time("created_at", server_default=now, nullable=False),
    )
    op.create_index("ix_interviews_job_id", "interviews", ["job_id"])
    op.create_table(
        "interview_messages",
        _uuid("id", primary_key=True),
        _uuid("interview_id", sa.ForeignKey("interviews.id", ondelete="CASCADE"), nullable=False),
        sa.Column("ordinal", sa.Integer(), nullable=False),
        sa.Column("question", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("lead", sa.Text()),
        sa.Column("text", sa.Text(), nullable=False),
        _time("created_at", server_default=now, nullable=False),
        sa.UniqueConstraint("interview_id", "ordinal", name="uq_interview_ordinal"),
    )


def downgrade() -> None:
    op.drop_table("interview_messages")
    op.drop_table("interviews")
