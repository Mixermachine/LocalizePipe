#!/usr/bin/env node
'use strict';

/*
 * Verifies JUnit XML results for the LocalizePipe UI E2E suite.
 *
 * Usage: node eval/scripts/check_ui_test_results.js <results-directory> --mode mock|real
 *          [--screenshots <screenshot-directory>] [--min-screenshots <n>]
 *          [--since-file <run-start-marker>] [--allow-nonwindows-crop-fallback]
 *
 * The dual-target suite must produce exactly the registered testcases in mock or real mode
 * (the mock contract testcase and mock-only negative/edge scenarios are excluded in real mode).
 * A missing or empty XML directory, skipped test, failure, error, duplicate case,
 * unexpected testcase count, or test stderr activation/screenshot-crop fallback lines fails
 * the gate. Optional evidence checks verify fresh timestamps (--since-file), valid non-empty
 * PNG screenshots and the mode-specific minimum screenshot count (17 mock / 10 real).
 * On non-Windows hosts (e.g. the Linux CI runner) WindowActivation is intentionally a no-op,
 * so BaseUiTest's uncropped fallback is expected; only that runner passes
 * --allow-nonwindows-crop-fallback, while Windows local gates keep crop fallback strict.
 */

const fs = require('fs');
const path = require('path');

const DEFAULT_MIN_SCREENSHOTS = {
  mock: 17,
  real: 10,
};

const SCENARIO_TESTCASES = [
  [
    'de.aarondietz.localizepipe.e2e.PluginStartupSmokeTest',
    ['startupOpensFirstRunOnboardingAndSkipsCleanly()'],
  ],
  [
    'de.aarondietz.localizepipe.e2e.OnboardingWizardE2ETest',
    ['completesFirstRunSetupAndPersistsCanonicalProjectSettings()'],
  ],
  [
    'de.aarondietz.localizepipe.e2e.ToolWindowTranslateE2ETest',
    ['scanTranslateAndWriteTranslationsFromToolWindow()'],
  ],
  [
    'de.aarondietz.localizepipe.e2e.SettingsTestTranslationAndReopenSetupE2ETest',
    ['settingsTestTranslationAndReopenSetupSkipFlow()'],
  ],
];

const MOCK_CONTRACT_TESTCASE = [
  'de.aarondietz.localizepipe.e2e.MockOllamaServerTest',
  ['mockContractCoversRequestClassificationPromptExtractionTranslationsAndEndpoints()'],
];

// Failure/negative/edge coverage is mock-only: real mode remains the four happy-path smoke tests.
const MOCK_ONLY_TESTCASES = [
  [
    'de.aarondietz.localizepipe.e2e.OnboardingNegativePathsMockE2ETest',
    ['prerequisiteFailureRecoveryModelsFailuresVerifyFailureAndLanguageNavigation()'],
  ],
  [
    'de.aarondietz.localizepipe.e2e.SettingsFailureAndPersistenceMockE2ETest',
    ['settingsFailureStatesPersistenceEffectsAndModelActions()'],
  ],
  [
    'de.aarondietz.localizepipe.e2e.ToolWindowActionsFailureAndCancelMockE2ETest',
    ['toolWindowActionsCancellationFailureRecoveryAndOfflineModelGap()'],
  ],
  [
    'de.aarondietz.localizepipe.e2e.EmptyProjectLifecycleMockE2ETest',
    ['emptyProjectSetupHintDurableSkipAndSecondLaunchPersistence()'],
  ],
  [
    'de.aarondietz.localizepipe.e2e.RichProjectLocaleMockE2ETest',
    ['composeMultiRootLocaleFoldersPluralsAndMalformedXmlStayIsolated()'],
  ],
  [
    'de.aarondietz.localizepipe.e2e.IdeFailureReportingProofTest',
    ['targetCisServerOverrideFailsTheTestWhenIdeErrorIsReported()'],
  ],
  [
    'de.aarondietz.localizepipe.e2e.OllamaProcessManagementMockE2ETest',
    ['processControlsPersistAndOnboardingStartFailureIsActionable()'],
  ],
];

function currentExpectedTestcases(mode) {
  const expected = new Map(SCENARIO_TESTCASES.map(([className, names]) => [className, names.slice()]));
  if (mode === 'mock') {
    expected.set(MOCK_CONTRACT_TESTCASE[0], MOCK_CONTRACT_TESTCASE[1].slice());
    for (const [className, names] of MOCK_ONLY_TESTCASES) {
      expected.set(className, names.slice());
    }
  }
  return expected;
}

function countExpectedTestcases(expected) {
  let count = 0;
  for (const names of expected.values()) {
    count += names.length;
  }
  return count;
}

let EXPECTED = new Map();
let EXPECTED_TESTCASE_COUNT = 0;
let MODE = 'mock';

function fail(message) {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

function parseAttributes(raw) {
  const attrs = {};
  const attrPattern = /([A-Za-z_][A-Za-z0-9_.:-]*)="([^"]*)"/g;
  let match;
  while ((match = attrPattern.exec(raw)) !== null) {
    attrs[match[1]] = match[2]
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
  }
  return attrs;
}

function decodeXml(value) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function main() {
  const args = process.argv.slice(2);
  let resultsDir = null;
  let mode = null;
  let screenshotsDir = null;
  let minScreenshots = null;
  let sinceFile = null;
  let allowNonWindowsCropFallback = false;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--mode') {
      mode = args[i + 1] || '';
      i += 1;
    } else if (arg.startsWith('--mode=')) {
      mode = arg.slice('--mode='.length);
    } else if (arg === '--screenshots') {
      screenshotsDir = args[i + 1] || '';
      i += 1;
    } else if (arg.startsWith('--screenshots=')) {
      screenshotsDir = arg.slice('--screenshots='.length);
    } else if (arg === '--min-screenshots') {
      minScreenshots = Number(args[i + 1]);
      i += 1;
    } else if (arg.startsWith('--min-screenshots=')) {
      minScreenshots = Number(arg.slice('--min-screenshots='.length));
    } else if (arg === '--since-file') {
      sinceFile = args[i + 1] || '';
      i += 1;
    } else if (arg.startsWith('--since-file=')) {
      sinceFile = arg.slice('--since-file='.length);
    } else if (arg === '--allow-nonwindows-crop-fallback') {
      allowNonWindowsCropFallback = true;
    } else if (resultsDir === null) {
      resultsDir = arg;
    } else {
      fail(`unexpected argument '${arg}'`);
    }
  }
  if (mode === null) {
    mode = 'mock';
  }
  if (!resultsDir || (mode !== 'mock' && mode !== 'real')) {
    fail('usage: node eval/scripts/check_ui_test_results.js <results-directory> --mode mock|real [--screenshots <dir>] [--min-screenshots <n>] [--since-file <file>] [--allow-nonwindows-crop-fallback]');
  }
  if (minScreenshots !== null && (!Number.isInteger(minScreenshots) || minScreenshots < 1)) {
    fail('--min-screenshots must be a positive integer');
  }
  if (minScreenshots !== null && !screenshotsDir) {
    fail('--min-screenshots requires --screenshots');
  }
  MODE = mode;
  EXPECTED = currentExpectedTestcases(mode);
  EXPECTED_TESTCASE_COUNT = countExpectedTestcases(EXPECTED);
  const resolvedDir = path.resolve(resultsDir);
  if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
    fail(`results directory does not exist: ${resolvedDir}`);
  }

  const xmlFiles = fs
    .readdirSync(resolvedDir)
    .filter((name) => /^TEST-.*\.xml$/.test(name))
    .sort();
  if (xmlFiles.length === 0) {
    fail(`no TEST-*.xml files found in ${resolvedDir}`);
  }

  const seen = new Map();
  const errors = [];
  let suiteCount = 0;
  let allowedCropFallbacks = 0;

  for (const fileName of xmlFiles) {
    const filePath = path.join(resolvedDir, fileName);
    const xml = fs.readFileSync(filePath, 'utf8');
    const suiteMatch = xml.match(/<testsuite\b([^>]*)>/);
    if (!suiteMatch) {
      errors.push(`${fileName}: missing <testsuite> element`);
      continue;
    }
    suiteCount += 1;
    const suiteAttrs = parseAttributes(suiteMatch[1]);
    const activationFailures = (xml.match(/\[e2e\] window activation did not confirm/g) || []).length;
    const cropFallbacks = (xml.match(/\[e2e\] screenshot crop fallback/g) || []).length;
    if (activationFailures > 0) {
      errors.push(`${fileName}: contains ${activationFailures} [e2e] window activation did not confirm stderr line(s)`);
    }
    if (cropFallbacks > 0) {
      if (allowNonWindowsCropFallback) {
        allowedCropFallbacks += cropFallbacks;
      } else {
        errors.push(`${fileName}: contains ${cropFallbacks} [e2e] screenshot crop fallback stderr line(s)`);
      }
    }
    for (const attr of ['tests', 'failures', 'errors', 'skipped']) {
      if (!(attr in suiteAttrs)) {
        errors.push(`${fileName}: testsuite missing ${attr} attribute`);
      }
    }
    for (const attr of ['failures', 'errors', 'skipped']) {
      if (Number(suiteAttrs[attr] || 0) !== 0) {
        errors.push(`${fileName}: testsuite has ${attr}=${suiteAttrs[attr]}`);
      }
    }

    const casePattern = /<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g;
    let caseMatch;
    let casesInFile = 0;
    while ((caseMatch = casePattern.exec(xml)) !== null) {
      casesInFile += 1;
      const attrs = parseAttributes(caseMatch[1]);
      const body = caseMatch[2] || '';
      const className = attrs.classname || '';
      const testName = decodeXml(attrs.name || '');
      if (!className || !testName) {
        errors.push(`${fileName}: testcase missing classname or name`);
        continue;
      }
      if (/<failure\b/.test(body)) {
        errors.push(`${className}#${testName}: contains <failure>`);
      }
      if (/<error\b/.test(body)) {
        errors.push(`${className}#${testName}: contains <error>`);
      }
      if (/<skipped\b/.test(body)) {
        errors.push(`${className}#${testName}: is skipped/aborted`);
      }
      const key = `${className}#${testName}`;
      if (seen.has(key)) {
        errors.push(`${key}: duplicate testcase (also in ${seen.get(key)})`);
      } else {
        seen.set(key, fileName);
      }
      if (!expectedNamesFor(className).includes(testName)) {
        errors.push(`${key}: unexpected testcase for this suite`);
      }
    }
    if (casesInFile === 0) {
      errors.push(`${fileName}: contains zero testcases`);
    }
    if ('tests' in suiteAttrs && Number(suiteAttrs.tests) !== casesInFile) {
      errors.push(`${fileName}: testsuite tests=${suiteAttrs.tests} but found ${casesInFile} testcases`);
    }
  }

  for (const [className, testNames] of EXPECTED.entries()) {
    for (const testName of testNames) {
      const key = `${className}#${testName}`;
      if (!seen.has(key)) {
        errors.push(`${key}: expected testcase is missing`);
      }
    }
  }
  if (seen.size !== EXPECTED_TESTCASE_COUNT) {
    errors.push(`expected ${EXPECTED_TESTCASE_COUNT} testcases, found ${seen.size}`);
  }

  if (sinceFile) {
    const markerPath = path.resolve(sinceFile);
    if (!fs.existsSync(markerPath)) {
      errors.push(`run-start marker does not exist: ${markerPath}`);
    } else {
      const markerTime = fs.statSync(markerPath).mtimeMs - 1000;
      for (const fileName of xmlFiles) {
        const filePath = path.join(resolvedDir, fileName);
        if (fs.statSync(filePath).mtimeMs + 1000 < markerTime) {
          errors.push(`${fileName}: XML timestamp predates the run marker (${sinceFile}); task did not rerun this file`);
        }
      }
    }
  }

  if (screenshotsDir) {
    const resolvedScreens = path.resolve(screenshotsDir);
    if (!fs.existsSync(resolvedScreens) || !fs.statSync(resolvedScreens).isDirectory()) {
      errors.push(`screenshots directory does not exist: ${resolvedScreens}`);
    } else {
      const pngs = fs.readdirSync(resolvedScreens).filter((name) => name.endsWith('.png')).sort();
      if (pngs.length === 0) {
        errors.push(`screenshots directory has no PNG files: ${resolvedScreens}`);
      }
      const requiredMin = Math.max(minScreenshots === null ? 1 : minScreenshots, DEFAULT_MIN_SCREENSHOTS[mode]);
      if (pngs.length < requiredMin) {
        errors.push(`expected at least ${requiredMin} screenshots (${mode} mode), found ${pngs.length} in ${resolvedScreens}`);
      }
      const markerTime = sinceFile && fs.existsSync(path.resolve(sinceFile))
        ? fs.statSync(path.resolve(sinceFile)).mtimeMs - 1000
        : null;
      for (const png of pngs) {
        const pngPath = path.join(resolvedScreens, png);
        const stat = fs.statSync(pngPath);
        if (!stat.isFile() || stat.size < 1000) {
          errors.push(`${png}: screenshot is empty or implausibly small (${stat.size} bytes)`);
          continue;
        }
        const header = fs.readFileSync(pngPath).subarray(0, 24);
        const pngSignature = '89504e470d0a1a0a';
        if (header.subarray(0, 8).toString('hex') !== pngSignature || header.subarray(12, 16).toString('ascii') !== 'IHDR') {
          errors.push(`${png}: not a valid PNG (bad signature/IHDR)`);
          continue;
        }
        const width = header.readUInt32BE(16);
        const height = header.readUInt32BE(20);
        if (width < 200 || height < 200) {
          errors.push(`${png}: screenshot dimensions too small (${width}x${height})`);
        }
        if (markerTime !== null && stat.mtimeMs + 1000 < markerTime) {
          errors.push(`${png}: screenshot timestamp predates the run marker (${sinceFile})`);
        }
      }
    }
  }

  if (errors.length > 0) {
    console.error(`UI test XML gate failed for ${resolvedDir}:`);
    for (const error of errors) {
      console.error(` - ${error}`);
    }
    process.exit(1);
  }

  const evidenceSuffix = [
    screenshotsDir ? `, screenshots=${path.resolve(screenshotsDir)}` : '',
    sinceFile ? `, freshSince=${path.resolve(sinceFile)}` : '',
  ].join('');
  const cropText = allowedCropFallbacks > 0
    ? `${allowedCropFallbacks} expected non-Windows crop fallback line(s) allowed`
    : 'zero activation/crop fallback lines';
  const evidenceText = `${seen.size} testcases across ${suiteCount} suite(s), zero skipped/failed/errored, ${cropText}`;
  console.log(
    `UI test XML gate passed for ${resolvedDir}: ${evidenceText}${evidenceSuffix}.`,
  );
}

function expectedNamesFor(className) {
  return EXPECTED.get(className) || [];
}

main();
