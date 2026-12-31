"""Remove candidate names from saved approvals; they are looked up by id when shown.

Revision ID: 0006
Revises: 0005
"""

from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("UPDATE approvals SET payload = payload - 'display_name' WHERE kind = 'outreach'")
    op.execute(
        """
        UPDATE approvals SET payload = jsonb_set(
            payload,
            '{candidates}',
            COALESCE(
                (SELECT jsonb_agg(c - 'display_name' ORDER BY n)
                 FROM jsonb_array_elements(payload -> 'candidates') WITH ORDINALITY AS t(c, n)),
                '[]'::jsonb
            )
        )
        WHERE kind = 'shortlist' AND jsonb_typeof(payload -> 'candidates') = 'array'
        """
    )


def downgrade() -> None:
    """The names are still on the candidates, so there is nothing to put back."""
