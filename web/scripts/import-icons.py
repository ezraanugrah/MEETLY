"""Writes web/src/components/icons.ts from the Android app's Material Symbols drawables.

    python3 web/scripts/import-icons.py   (from the repository root)

Add a name to NAMES after importing its drawable with scripts/import_material_symbols.py.
"""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DRAWABLES = ROOT / "android/core/designsystem/src/main/res/drawable"
OUTPUT = ROOT / "web/src/components/icons.ts"
NAMES = ["add", "arrow_back", "call_end", "check", "close", "content_copy", "group", "info", "link",
         "lock", "logout", "mic", "mic_off", "more_horiz", "person", "screen_share", "translate",
         "videocam", "videocam_off", "visibility", "wifi_off"]

lines = [
    "// Material Symbols Rounded (Apache License 2.0), the same paths as the Android app's",
    "// vector drawables (android/core/designsystem, imported by scripts/import_material_symbols.py).",
    '// Drawn in a 960 × 960 box whose top edge is y = -960 (viewBox "0 -960 960 960").',
    "// Regenerate with web/scripts/import-icons.py after adding a drawable there.",
    "",
    "export const ICON_PATHS = {",
]
for name in NAMES:
    paths = re.findall(r'android:pathData="([^"]+)"', (DRAWABLES / f"ic_{name}.xml").read_text())
    assert len(paths) == 1, name
    key = re.sub(r"_(\w)", lambda m: m.group(1).upper(), name)
    lines.append(f"  {key}: '{paths[0]}',")
lines += ["} as const;", "", "export type IconName = keyof typeof ICON_PATHS;", ""]
OUTPUT.write_text("\n".join(lines))
print(f"Wrote {OUTPUT.relative_to(ROOT)}")
