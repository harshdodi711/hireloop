"""keep the original resume file so recruiters can open the PDF

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-04 16:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: str | Sequence[str] | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Nullable: resumes uploaded before this change only kept their text.
    op.add_column("documents", sa.Column("file_data", sa.LargeBinary(), nullable=True))
    op.add_column("documents", sa.Column("content_type", sa.String(length=100), nullable=True))


def downgrade() -> None:
    op.drop_column("documents", "content_type")
    op.drop_column("documents", "file_data")
