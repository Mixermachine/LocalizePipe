#!/usr/bin/env bash
# ui-preview.sh — render every UI scenario and report where the images are.
#
# The rendering itself lives in Kotlin, because the panel is a real IntelliJ component:
#   src/test/kotlin/de/aarondietz/localizepipe/ui/swing/PanelScenarioGalleryTest.kt
# This script is the operator's door into it, and does the parts a test cannot: telling you what
# landed and leaving the build directory tidy.
#
# Usage: .pi/ui/ui-preview.sh [test-name-filter]
#   default filter renders the full gallery (all scenarios, Darcula).
set -euo pipefail

cd "$(dirname "$0")/../.." || exit 1
FILTER="${1:-*PanelScenarioGalleryTest}"

echo "Rendering UI previews ($FILTER)…"
./gradlew.bat test --tests "$FILTER" --no-build-cache --rerun-tasks --console=plain \
  | grep -E "BUILD|FAILED" || true

echo
# Whichever render just ran: the gallery writes to panel-gallery/, the settings page to
# settings-preview/. Pick the newest report rather than hard-coding one path.
REPORT=$(ls -t build/tmp/*/report.txt 2>/dev/null | head -1 || true)
if [ -n "${REPORT:-}" ]; then
  OUT=$(dirname "$REPORT")
  echo "── report ($OUT) ─────────────────────────────────────────"
  cat "$REPORT"
  echo "──────────────────────────────────────────────────────────"
else
  echo "No report under build/tmp/*/report.txt — the render did not run."
  exit 1
fi

echo
echo "PNG files:"
for f in "$OUT"/*.png; do
  [ -e "$f" ] || continue
  printf '  %-46s %8s bytes\n' "$f" "$(wc -c < "$f" | tr -d ' ')"
done

echo
echo "Next:"
echo "  node .pi/ui/inspect.js $OUT/<name>.png          # size, ink, clipping, content bands"
echo "  node .pi/ui/crop.js    $OUT/<name>.png 0 90 700 220 3   # zoom into a region"
echo "  node .pi/ui/diff.js    $OUT/a.png $OUT/b.png    # what changed between two renders"
