import io
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\export_routing_dataset.js'
s = io.open(p, encoding='utf-8').read()

anchor = """    if (entry.isSource) entry.support = 'SOURCE';"""
assert anchor in s
new = """    // Operator policy outranks the measurement: a language marked non-working in eval/language_status.json is not
    // routed locally even if some family happens to score ACCEPTABLE on the old instrument. The status file is
    // policy and survives regeneration; this line is what carries it into the derived dataset.
    const status = languageStatus.statuses[entry.tag];
    const nonWorking = status && statusLib.NON_WORKING.has(status.status) && status.excludeFromRuns !== false;
    if (entry.isSource) entry.support = 'SOURCE';
    else if (nonWorking) entry.support = 'UNSUPPORTED_LOCAL';"""
s = s.replace(anchor, new, 1)

anchor2 = """    entry.isCloudOnly = entry.support === 'UNSUPPORTED_LOCAL';"""
assert anchor2 in s
new2 = """    entry.isCloudOnly = entry.support === 'UNSUPPORTED_LOCAL';
    if (!entry.isSource && nonWorking) {
      // Recorded so the reason is visible in the dataset a reader actually opens, not only in the policy file.
      entry.statusNote = status.reason;
      entry.bestFamily = null;
      entry.minSufficientFamily = null;
    }"""
s = s.replace(anchor2, new2, 1)

# loader import + status read
anchor3 = "const TARGETS = path.join(ROOT, 'eval', 'dataset', 'all_supported_targets.json');"
assert anchor3 in s
new3 = anchor3 + """
const statusLib = require('./lib/language_status');
const languageStatus = statusLib.load();"""
s = s.replace(anchor3, new3, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('export carries the policy into the derived dataset')
