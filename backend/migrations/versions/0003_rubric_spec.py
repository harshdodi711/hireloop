"""locked intake rubric: structured spec and version

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-04 12:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003"
down_revision: str | Sequence[str] | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "rubrics", sa.Column("spec", postgresql.JSONB(astext_type=sa.Text()), nullable=True)
    )
    op.add_column("rubrics", sa.Column("version", sa.String(length=20), nullable=True))


def downgrade() -> None:
    op.drop_column("rubrics", "version")
    op.drop_column("rubrics", "spec")
