"""Write the API's OpenAPI schema to a file: `uv run python scripts/dump_openapi.py out.json`.

The frontend turns it into TypeScript types (`npm run gen:api`), so the API is the single
source of truth for request and response shapes.
"""

import json
import sys
from pathlib import Path

from app.main import create_app

out = Path(sys.argv[1] if len(sys.argv) > 1 else "openapi.json")
out.write_text(json.dumps(create_app().openapi(), indent=2), encoding="utf-8")
print(f"wrote {out}")
