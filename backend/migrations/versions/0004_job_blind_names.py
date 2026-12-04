"""per-job "hide candidate names" setting

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-04 15:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: str | Sequence[str] | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Existing jobs keep showing names, as the old global toggle did by default.
    op.add_column(
        "jobs",
        sa.Column("blind_names", sa.Boolean(), server_default=sa.false(), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("jobs", "blind_names")
