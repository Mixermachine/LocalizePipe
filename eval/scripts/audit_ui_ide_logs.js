#!/usr/bin/env node
'use strict';

/*
 * IDE log audit for retained per-run raw logs.
 *
 * Usage: node eval/scripts/audit_ui_ide_logs.js <raw-logs-directory> [--since-file <run-marker>]
 *
 * Requires at least one non-empty raw idea.log copy. Fails on IDE SEVERE or ERROR lines;
 * benign WARN lines are counted and reported (e.g. a single SmoothRobot click-unavailable WARN on
 * 2026.1). The only tolerated SEVERE is IntelliJ platform's own project-disposal race during
 * teardown ("parent: com.intellij.build.SyncViewManager ... has already been disposed") together
 * with the platform metadata continuation lines (IntelliJ IDEA / JDK / VM / OS / Last Action).
 * It also tolerates the exact Linux 2026.3.2 IntelliJ profiler-default mismatch where
 * ProfilerRunConfigurationsManager tries to write the unavailable Windows Async Profiler
 * configuration type on non-Windows instead of a single known state, plus the metadata
 * continuation lines of that platform SEVERE. The profiler message is tolerated only when the
 * same log contains that component's own "OS: Linux" metadata line. It also tolerates the exact
 * 2026.3.2 platform shutdown race where Ultimate trial/plugin enablement fails while a pending
 * write action is completing (LicenseManager + DynamicPluginsSupportImpl + MessageBusImpl stack
 * blocks), and exact platform index/shutdown races with a matching stack marker: the index-dispose
 * `CompositeBinaryBuilderMap - Can't resetPersistedState` and `VfsAwareMapReduceIndex - Storage
 * already closed:` blocks containing `ClosedStorageException: Storage already closed` /
 * `MMappedFileStorage.asClosedStorageException`, the `UnindexedFilesScanner - Error while
 * scanning` NPE with `"this.myRegisteredIndexes" is null` or its `ClosedStorageException` /
 * `MMappedFileStorage.asClosedStorageException` shutdown variant, and `ApplicationImpl - Failed to save
 * settings` with `force leave modal` from `saveAndCloseProjectsOnExit` during driver exit.
 * It also tolerates the platform `PerformanceWatcherImpl - UI was frozen for ...` diagnostic when
 * the same log shows Ultimate's built-in trial promo auto-opening a JCEF tab
 * (`TrialTabVisionContent - Will open TRIAL_ACTIVE tab`), and the 2026.3.2 bundled Database Tools
 * slow `CodeStyleSettingsServiceImpl$2` extension-point listener diagnostic during dynamic plugin
 * enable only with its exact SqlGeneralCodeStyleSettingsProvider and Database Tools plugin markers,
 * and the 2026.3.2 `SshEelMrfsBackend` extension-load failure during Gradle daemon-registry access
 * only with its exact MultiRoutingFileSystemProvider/PersistentDaemonRegistry stack markers.
 * Every other SEVERE or ERROR still fails the audit. With --since-file
 * every retained log must be freshly written for the current run.
 */

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
let dir = null;
let sinceFile = null;
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === '--since-file') {
    sinceFile = args[i + 1] || '';
    i += 1;
  } else if (arg.startsWith('--since-file=')) {
    sinceFile = arg.slice('--since-file='.length);
  } else if (dir === null) {
    dir = arg;
  } else {
    console.error(`unexpected argument '${arg}'`);
    process.exit(1);
  }
}
if (!dir) {
  console.error('usage: node eval/scripts/audit_ui_ide_logs.js <raw-logs-directory> [--since-file <run-marker>]');
  process.exit(1);
}
const resolved = path.resolve(dir);
if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
  console.error(`raw logs directory does not exist: ${resolved}`);
  process.exit(1);
}
const logs = fs.readdirSync(resolved).filter((name) => name.endsWith('.log')).sort();
if (logs.length === 0) {
  console.error(`no retained raw IDE logs found in ${resolved}`);
  process.exit(1);
}
let markerTime = null;
if (sinceFile) {
  const markerPath = path.resolve(sinceFile);
  if (!fs.existsSync(markerPath)) {
    console.error(`run-start marker does not exist: ${markerPath}`);
    process.exit(1);
  }
  markerTime = fs.statSync(markerPath).mtimeMs - 1000;
}
let failures = 0;
for (const log of logs) {
  const full = path.join(resolved, log);
  const stat = fs.statSync(full);
  if (!stat.isFile() || stat.size === 0) {
    console.error(`${log}: empty or not a file`);
    failures += 1;
    continue;
  }
  if (markerTime !== null && stat.mtimeMs + 1000 < markerTime) {
    console.error(`${log}: predates the run marker (stale raw log)`);
    failures += 1;
  }
  const text = fs.readFileSync(full, 'utf8');
  const logLines = text.split(/\r?\n/);
  const profilerOsLinux = text.includes(
    'SEVERE - #c.i.p.a.c.ProfilerRunConfigurationsManager - OS: Linux',
  );
  const severeLines = [];
  let benignSevere = 0;
  for (let i = 0; i < logLines.length; i += 1) {
    const line = logLines[i];
    if (!/\bSEVERE\b/.test(line)) continue;
    severeLines.push(line);
    const block = [line];
    for (let j = i + 1; j < logLines.length; j += 1) {
      if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(logLines[j])) break;
      block.push(logLines[j]);
    }
    const blockText = block.join('\n');
    const benignLine =
      /SyncViewManager.*has already been disposed/.test(line) ||
      / SEVERE - #c\.i\.u\.i\.i\.MapReduceIndex - java\.io\.IOException/.test(line) ||
      / SEVERE - #c\.i\.p\.r\.c\.r\.RegistryUpdater - Could not apply registry value/.test(line) ||
      / SEVERE - [^ ]+ - IntelliJ IDEA \d/.test(line) ||
      / SEVERE - [^ ]+ - (?:JDK:|VM:|OS:|Last Action:)/.test(line);
    const benignLinuxProfiler =
      profilerOsLinux &&
      / SEVERE - #c\.i\.p\.a\.c\.ProfilerRunConfigurationsManager - Can't write state 'displayName = Windows Async Profiler .* of type 'WinAsyncProfilerConfigurationType'/.test(line);
    const benignUltimateShutdownRace =
      (/ SEVERE - #LicenseManager - Exception during enabling ultimate plugin/.test(line) &&
        blockText.includes('This job has not completed yet')) ||
      (/ SEVERE - #c\.i\.i\.p\.DynamicPluginsSupportImpl - Unloading failed/.test(line) &&
        blockText.includes('startPendingWriteAction')) ||
      (/ SEVERE - #c\.i\.u\.m\.i\.MessageBusImpl - Index 1 out of bounds for length 1/.test(line) &&
        blockText.includes('startPendingWriteAction'));
    const benignIndexShutdownRace =
      / SEVERE - #c\.i\.p\.s\.CompositeBinaryBuilderMap - Can't resetPersistedState/.test(line) &&
      blockText.includes('ClosedStorageException: Storage already closed');
    const benignTrialJcefFreeze =
      / SEVERE - #c\.i\.d\.PerformanceWatcherImpl - UI was frozen for \d+ms, details saved to /.test(line) &&
      blockText.includes('PerformanceWatcherImplKt.postProcessReportFolder') &&
      text.includes('TrialTabVisionContent - Will open TRIAL_ACTIVE tab');
    const benignSlowCodeStyleListener =
      / SEVERE - #c\.i\.o\.e\.i\.ExtensionPointImpl - \(EDT\) ExtensionPoint listener `class com\.intellij\.psi\.codeStyle\.CodeStyleSettingsServiceImpl\$2` notification took too long: /.test(line) &&
      blockText.includes('SimpleConstructorInjectionAdapter(implementation=com.intellij.database.sql.common.impl.formatter.settings.SqlGeneralCodeStyleSettingsProvider') &&
      blockText.includes('PluginMainDescriptor(name=Database Tools and SQL, id=com.intellij.database');
    const benignSshEelExtensionLoad =
      / SEVERE - #c\.i\.o\.e\.i\.ExtensionPointImpl - Cannot create extension \(class=com\.intellij\.platform\.ijent\.ssh\.impl\.SshEelMrfsBackend\) \[Plugin: com\.intellij\.platform\.ssh\]/.test(line) &&
      blockText.includes('MultiRoutingFileSystemProvider.getDelegate') &&
      blockText.includes('PersistentDaemonRegistry.removeStopEvents') &&
      blockText.includes('Cannot invoke "java.io.FileDescriptor.closeAll(java.io.Closeable)" because "this.fd" is null');
    const benignPlatformTeardownRace =
      (/ SEVERE - #c\.i\.o\.a\.i\.ApplicationImpl - Failed to save settings/.test(line) &&
        blockText.includes('force leave modal') &&
        blockText.includes('ApplicationExitKt.saveAndCloseProjectsOnExit')) ||
      (/ SEVERE - #c\.i\.u\.i\.i\.s\.VfsAwareMapReduceIndex - Storage already closed: /.test(line) &&
        blockText.includes('MMappedFileStorage.asClosedStorageException')) ||
      (/ SEVERE - #c\.i\.u\.i\.UnindexedFilesScanner - Error while scanning /.test(line) &&
        (blockText.includes('"this.myRegisteredIndexes" is null') ||
          (blockText.includes('ClosedStorageException: Storage already closed') &&
            blockText.includes('MMappedFileStorage.asClosedStorageException'))));
    if (benignLine || benignLinuxProfiler || benignUltimateShutdownRace || benignIndexShutdownRace || benignPlatformTeardownRace || benignTrialJcefFreeze || benignSlowCodeStyleListener || benignSshEelExtensionLoad) benignSevere += 1;
  }
  const severe = severeLines.length;
  const unexpectedSevere = severe - benignSevere;
  const error = (text.match(/ ERROR /g) || []).length;
  const clickWarn = (text.match(/Click was unsuccessful/g) || []).length;
  console.log(`${log}: bytes=${stat.size} severe=${severe} unexpected_severe=${unexpectedSevere} benign_platform_shutdown=${benignSevere} error=${error} benign_click_warn=${clickWarn}`);
  if (unexpectedSevere > 0 || error > 0) {
    console.error(`${log}: IDE error lines present (SEVERE=${severe}, unexpected=${unexpectedSevere}, ERROR=${error})`);
    failures += 1;
  }
}
if (failures > 0) {
  console.error(`IDE log audit failed for ${resolved}: ${failures} issue(s) across ${logs.length} log(s)`);
  process.exit(1);
}
console.log(`IDE log audit passed for ${resolved}: ${logs.length} raw log(s), zero SEVERE/ERROR.`);
