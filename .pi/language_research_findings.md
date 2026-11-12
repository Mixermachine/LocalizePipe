# Global Language Recommendations & Findings

This file records findings from the evaluation of all 185 languages across subagents using `router-group/gemini-3-8-flash-high`.
Grounding criteria:
- Official and prevalent digital / mobile app script in local use.
- Script duality or transition (e.g. Cyrillic vs Latin, Arabic vs Latin/Devanagari).
- Only flag candidates where an explicit script override or recommendation is beneficial. Having NO recommendation is preferred for standard languages.

| Language Tag | Status / Recommendation | Recommended Override | Reason / Local Digital Usage |
|---|---|---|---|
| `bjn-Arab` | Recommendation | `bjn-Latn` | Banjarese is listed in TranslateGemma paper as `bjn-Arab` (Jawi). Everyday app users in South Kalimantan use Latin. If targeting general mobile UI, `bjn-Latn` avoids Arabic script mismatch. |
| `bm-Nkoo` | Recommendation | `bm-Latn` | Bambara in N'Ko script is RTL and specialized. General mobile app users in Mali use Latin orthography (`bm-Latn`). |
| `iu` | Recommendation | `iu-Latn` or `iu-Cans` | Inuktitut has active dual-script usage (Canadian Aboriginal Syllabics vs Latin Qaliujaaqpait). Bare `iu` defaults to Syllabics in CLDR. Pinning `iu-Latn` or `iu-Cans` avoids script mismatch. |
| `crh` / `crh-Latn` | Recommendation / Info | `crh-Latn` | Crimean Tatar: TranslateGemma explicitly supports `crh-Latn`. Pinning `crh-Latn` prevents Cyrillic drift and matches modern digital/mobile UI standards. |
| `ku` | Recommendation / Warning | `ku-Latn` or `ckb` | Kurdish is a macrolanguage with opposing scripts and directions: Northern Kurdish / Kurmanji uses Latin (`ku-Latn` / `kmr`), while Central Kurdish / Sorani uses Arabic RTL (`ckb`). Bare `ku` risks script mixing and RTL layout breakage. |
| `sd` | Recommendation / Warning | `sd-Arab` or `sd-Deva` | Sindhi has a sharp geopolitical script division: Pakistan uses Perso-Arabic RTL (`sd-Arab`, 90%+ speakers), India uses Devanagari (`sd-Deva`). TranslateGemma only lists `sd-Deva` in tables; base `sd` risks Devanagari output where Arabic is expected. |
| `sr` | Info / Recommendation | `sr-Latn` or `sr-Cyrl` | Serbian operates under active digraphia. Official state is Cyrillic, but consumer app UI in Serbia is 80%+ Latin. Pinning script avoids unexpected Cyrillic default. |
| `tk` | Recommendation | `tk-Latn` | Turkmen transitioned to Latin in 1993/1999 for all education, apps, and administration. Bare `tk` in translation models often hallucinates Soviet Cyrillic or Iranian Perso-Arabic. Pinning `tk-Latn` guarantees modern Latin app UI. |
| `uz` | Recommendation | `uz-Latn` | Uzbek officially transitioned to Latin in 1993. Modern mobile apps, banking (Payme, Click, Uzum), and system UIs in Uzbekistan are exclusively Latin. Bare `uz` causes models to drift into Cyrillic due to mixed corpora. Override `uz-Latn` pins Latin output. |
| `zh` | Info / Recommendation | `zh-CN` (Simplified) or `zh-TW` (Traditional) | Bare `zh` omits script/region. TranslateGemma has no bare `zh` model (only `zh-CN` and `zh-TW`). Setting an explicit tag avoids script mixing and font fallback defects. |
plea