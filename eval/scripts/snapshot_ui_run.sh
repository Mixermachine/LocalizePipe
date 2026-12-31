#!/usr/bin/env bash
set -euo pipefail
TASK="$1"       # testUi | testUiCurrent
MODE="$2"       # mock | real
DESTNAME="$3"   # e.g. phase2_7_final_mock_261_run1 (never overwrite Phase 1 snapshot names)
LOGNAME="$4"
DEST="eval/reports/e2e_artifacts_2026-12-26/${DESTNAME}"
if [ "$MODE" = "real" ]; then
  OUTDIR="${TASK}RealOllama"
else
  OUTDIR="$TASK"
fi
rm -rf "$DEST"
mkdir -p "$DEST/results" "$DEST/screenshots" "$DEST/ide_logs"
cp -p build/tmp/"${LOGNAME}.start" "$DEST/run.start" 2>/dev/null || true
cp -p eval/scripts/snapshot_ui_run.sh "$DEST/snapshot_ui_run.sh"
cp -p build/test-results/"$OUTDIR"/TEST-*.xml "$DEST/results/"
cp -p build/reports/ui-test-screenshots/"$OUTDIR"/*.png "$DEST/screenshots/"
if [ -d build/reports/ui-test-screenshots/"$OUTDIR"/raw_logs ]; then
  mkdir -p "$DEST/raw_logs"
  cp -p build/reports/ui-test-screenshots/"$OUTDIR"/raw_logs/* "$DEST/raw_logs/" 2>/dev/null || true
fi
python3 - "$DEST/screenshots" > "$DEST/screenshot_audit.txt" <<'PYAUDIT'
import os, struct, sys
d = sys.argv[1]
for name in sorted(os.listdir(d)):
    if not name.endswith('.png'):
        continue
    path = os.path.join(d, name)
    with open(path, 'rb') as f:
        data = f.read(24)
    if data[:8] != b'\x89PNG\r\n\x1a\n':
        print(f'INVALID {name}')
        continue
    w, h = struct.unpack('>II', data[16:24])
    print(f'{name} {w}x{h} {os.path.getsize(path)} bytes')
PYAUDIT
# Preserve readable Gradle log; the visible runner writes UTF-16LE on Windows PowerShell 5.
iconv -f UTF-16LE -t UTF-8 build/tmp/"${LOGNAME}.log" > "$DEST/gradle.log" 2>/dev/null || cp build/tmp/"${LOGNAME}.log" "$DEST/gradle.log"
{
  echo "screenshot_crop_fallbacks=$(grep -c '\[e2e\] screenshot crop fallback' "$DEST/gradle.log" || true)"
  echo "window_activation_failures=$(grep -c '\[e2e\] window activation did not confirm' "$DEST/gradle.log" || true)"
  echo "xml_activation_failures=$(grep -l '\[e2e\] window activation did not confirm' "$DEST"/results/TEST-*.xml 2>/dev/null | wc -l)"
  echo "marker_copied=$([ -f "$DEST/run.start" ] && echo yes || echo no)"
  echo "retained_raw_logs=$(find "$DEST/raw_logs" -name '*.log' -type f 2>/dev/null | wc -l)"
  echo "raw_ide_log_audit:"
  node eval/scripts/audit_ui_ide_logs.js "$DEST/raw_logs" || true
} > "$DEST/harness_audit.txt"

START_MARKER="build/tmp/${LOGNAME}.start"
if [ ! -f "$START_MARKER" ]; then START_MARKER="build/tmp/${LOGNAME}.log"; fi
if [ "$TASK" = "testUi" ]; then
  ROOT="out/ide-tests/tests/IU-261.22158.277"
else
  ROOT="out/ide-tests/tests/IU-263.9005.84"
fi

{
  echo "Run: task=$TASK mode=$MODE dest=$DESTNAME log=$LOGNAME snapshot=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "Result XML dir: build/test-results/$OUTDIR"
  echo "Screenshot dir: build/reports/ui-test-screenshots/$OUTDIR"
  echo "IDE log root: $ROOT"
  while IFS= read -r -d '' f; do
    rel="${f#out/ide-tests/}"
    safe="${rel//\//__}"
    cp -p "$f" "$DEST/ide_logs/$safe"
    echo "FILE $f"
    echo "  copied_as=$safe"
    echo "  mtime=$(stat -c %y "$f" 2>/dev/null || true)"
    echo "  SEVERE=$(grep -c 'SEVERE' "$f" 2>/dev/null || true)"
    echo "  ERROR=$(grep -c ' ERROR ' "$f" 2>/dev/null || true)"
    echo "  e2e_activation_lines=$(grep -c '\[e2e\]' "$f" 2>/dev/null || true)"
    echo "  click_unsuccessful=$(grep -c 'Click was unsuccessful' "$f" 2>/dev/null || true)"
  done < <(find "$ROOT" -name idea.log -newer "$START_MARKER" -print0 2>/dev/null | sort -z)
} > "$DEST/ide_log_audit.txt"

# Extract stdout diagnostics from retained JUnit XML without altering the original XML.
python3 - "$DEST/results" "$DEST/system_out_diagnostics.txt" <<'PY'
import glob, html, os, sys
results_dir, output = sys.argv[1], sys.argv[2]
parts = []
for path in sorted(glob.glob(os.path.join(results_dir, "TEST-*.xml"))):
    import xml.etree.ElementTree as ET
    root = ET.parse(path).getroot()
    for suite in root.iter("testsuite"):
        out = suite.find("system-out")
        if out is not None and (out.text or "").strip():
            parts.append("=== suite %s system-out\n%s" % (suite.get("name"), out.text))
    for case in root.iter("testcase"):
        out = case.find("system-out")
        if out is not None and (out.text or "").strip():
            parts.append("=== testcase %s#%s system-out\n%s" % (case.get("classname"), case.get("name"), out.text))
with open(output, "w", encoding="utf-8") as handle:
    handle.write("\n".join(parts))
PY
echo "SNAP $DEST"
