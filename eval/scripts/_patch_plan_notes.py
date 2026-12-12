import io
p = r'C:\git\LocalizePipe-2026-10-29\eval\plans\2026-12-05-steering-improvement-program.md'
s = io.open(p, encoding='utf-8').read()

def insert_after(anchor, text, label):
    global s
    assert anchor in s, 'missing anchor: ' + label
    s = s.replace(anchor, anchor + text, 1)

insert_after(
    "## 3. Design: selection and confirmation by family (no row holdout)\n",
    "\n> **Amended by §11 (2026-12-08).** Selection and confirmation are no longer two disjoint pairs of families.\n"
    "> Tier A is `index-translate-9b` + `translategemma-12b` and decides; tier B (`27b`, `35b`) is measured at A0 only\n"
    "> and can only veto a tier-A text, never promote one. The reasoning below is kept because it explains why the\n"
    "> old split existed, and why replacing it with a product-shaped split is legitimate where the old one was not:\n"
    "> the old split chose families to protect a test, the new one chooses families because developers run them.\n",
    'section 3')

insert_after(
    "## 5. Budget (invariant 1c, computed for this design)\n",
    "\n> **Superseded by §11.5 (2026-12-08).** The 160 + 2·L_t call design belonged to a four-family selection over four\n"
    "> arms and a langth ladder. That ladder was measured and did not pay (§7b-bis), so the rungs are gone; and the\n"
    "> scope is two families, not four. The live budget is **80 calls base, 96 hard cap, ≈ $2.80 per cohort round**.\n",
    'section 5')

insert_after(
    "6. **Noise floor.** `selfFlip` = share of rows where `J` differs between two A0 judgements of the same\n",
    "   > **Amended (2026-12-08):** the multiplicity family is the number of comparisons a round actually **gates**,\n"
    "   > not a hard-coded 48. The 48 was a *cell* count from an earlier budget table reused as a *test* count, which\n"
    "   > multiplied every p by 48 and reported pAdj = 1.00 for real effects (p 0.043 × 48 = 2.06). See\n"
    "   > `decide_steering_arms.js` (`holmN = max(declared, gated comparisons)`) and the whitelisted `--rule`.\n",
    'section 6.6')

io.open(p, 'w', encoding='utf-8').write(s)
print('supersession notes added to 3, 5 and 6.6')
