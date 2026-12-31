import io

p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s = io.open(p, encoding='utf-8').read()


def rep(old, new, label):
    global s
    assert old in s, 'missing anchor: ' + label
    s = s.replace(old, new, 1)


# --- Round plan enforcement: the pre-registration must be a file the script reads, not prose in a plan.
rep("""const RULE = arg('rule', 'ladder');""",
    """// ---- pre-registration, enforced -------------------------------------------------------------
// `eval/runs/steering-<round>/_round_plan.json` is written before translation and binds the rule, families,
// shipping cells, arms file hash and multiplicity width. Without reading it, "declared before measuring" is a
// sentence in a document and the rule can be chosen after the verdicts exist.
const ROUND_PLAN_PATH = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, '_round_plan.json');
function loadRoundPlan() {
  if (!fs.existsSync(ROUND_PLAN_PATH)) {
    fail(9, `no pre-registration at ${path.relative(ROOT, ROUND_PLAN_PATH)}: write the round plan before measuring`);
  }
  const plan = readJson(ROUND_PLAN_PATH);
  if (!plan || !plan.rule) fail(9, `${path.relative(ROOT, ROUND_PLAN_PATH)} carries no rule`);
  for (const field of ['families', 'cohort', 'arms']) {
    if (!Array.isArray(plan[field]) || !plan[field].length) fail(9, `round plan is missing ${field}`);
  }
  if (!Number.isFinite(Number(plan.holmN))) fail(9, 'round plan is missing holmN');
  if (!String(plan.armsSha256 || '').match(/^[0-9a-f]{64}$/)) fail(9, 'round plan is missing armsSha256 (bind it to the arms file)');
  return plan;
}
const ROUND_PLAN = loadRoundPlan();

const RULE = arg('rule', 'ladder');""",
    'round plan loader')

rep("""if (!['ladder', 'legacy', 'clear'].includes(RULE)) fail(2, `unknown --rule=${RULE} (expected ladder, legacy or clear)`);""",
    """if (!['ladder', 'legacy', 'clear'].includes(RULE)) fail(2, `unknown --rule=${RULE} (expected ladder, legacy or clear)`);
if (RULE !== ROUND_PLAN.rule) {
  fail(9, `round plan declared --rule=${ROUND_PLAN.rule}, this run is --rule=${RULE}: a rule cannot be chosen after the verdicts exist`);
}""",
    'rule must match plan')

# --- The plan's shipping cells and multiplicity must match the invocation.
rep("""const isGated = (c) => SHIPPING.size === 0 || Boolean(SHIPPING.get(c.tag) && SHIPPING.get(c.tag).has(c.family));""",
    """const isGated = (c) => SHIPPING.size === 0 || Boolean(SHIPPING.get(c.tag) && SHIPPING.get(c.tag).has(c.family));
{
  const planned = new Set(ROUND_PLAN.shipping || []);
  const invoked = new Set([...SHIPPING].flatMap(([tag, fams]) => [...fams].map(f => `${tag}:${f}`)));
  if (planned.size && invoked.size && [...invoked].some(x => !planned.has(x))) {
    fail(9, `--shipping names cells the round plan did not pre-register: ${[...invoked].filter(x => !planned.has(x)).join(', ')}`);
  }
  for (const family of SELECTION) {
    if (!ROUND_PLAN.families.includes(family)) {
      fail(9, `--selection-families includes ${family}, which the round plan does not pre-register`);
    }
  }
}""",
    'shipping and families must match plan')

# --- holmN comes from the plan; --holm-n may only confirm it.
rep("""const holmN = Math.max(Number.isFinite(DECLARED_HOLM_N) && DECLARED_HOLM_N !== null ? DECLARED_HOLM_N : 0, gatedPlanned.length);""",
    """const holmN = Math.max(Number(ROUND_PLAN.holmN), gatedPlanned.length);
if (DECLARED_HOLM_N !== null && Number.isFinite(DECLARED_HOLM_N) && DECLARED_HOLM_N !== holmN) {
  fail(9, `--holm-n=${DECLARED_HOLM_N} disagrees with the pre-registered ${holmN}`);
}""",
    'holmN from plan')

# --- arms file must be the one the plan pre-registered.
rep("""const armsPath = path.isAbsolute(ARMS_FILE) ? ARMS_FILE : path.join(ROOT, ARMS_FILE);""",
    """const armsPath = path.isAbsolute(ARMS_FILE) ? ARMS_FILE : path.join(ROOT, ARMS_FILE);
{
  const armsSha = crypto.createHash('sha256').update(fs.readFileSync(armsPath)).digest('hex');
  if (ROUND_PLAN.armsSha256 !== armsSha) {
    fail(9, `arms file hash ${armsSha.slice(0, 8)} does not match the pre-registered ${String(ROUND_PLAN.armsSha256).slice(0, 8)}`);
  }
}""",
    'arms hash must match plan')

io.open(p, 'w', encoding='utf-8').write(s)
print('round-plan enforcement wired')
