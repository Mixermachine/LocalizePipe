const batches = args.batches;
const model = "router-group/gemini-3-8-flash-high";

const tasks = batches.map(b => ({
  key: b.name,
  agent: "reviewer",
  model: model,
  task: `You are an expert computational linguist researching language localization for mobile/desktop apps (Android & Compose Multiplatform) and neural translation models (TranslateGemma / LLMs).

Evaluate these 3 languages: ${b.langs.join(", ")}.

CRITICAL CRITERIA:
1. Target: Real-world digital and app usage by local populations. If people in the country/region almost universally use the Latin alphabet for mobile apps / UI (or Cyrillic, Arabic, Devanagari, etc.), evaluate if the base ISO tag defaults to the wrong script in translation models or creates ambiguity.
2. Note on Cyrillic vs Latin: For languages with historical or active dual-script usage (e.g. Kazakh, Uzbek, Azerbaijani, Serbian, Bosnian, Tatar, Kurdish, etc.), what script is the official, everyday digital standard in mobile apps? Does TranslateGemma or other LLMs require a specific BCP-47 tag (e.g. \`az-Latn\`, \`uz-Latn\`, \`kk-Cyrl\` vs \`kk-Latn\`, \`ku-Latn\` vs \`ku-Arab\`)?
3. Strict rule: HAVING NO RECOMMENDATION IS GOOD. Do NOT invent recommendations for well-standardized languages (e.g. English, German, French, Spanish, Russian, Polish, Arabic, etc.). Only recommend an override or note if there is a concrete script nuance, ambiguity, active script reform/transition, or translation model trap.

Output a structured evaluation for each of the 3 languages:
- Language tag & name:
- Primary digital/app script in local everyday use:
- Script ambiguity / duality (Yes/No, explain if Yes):
- Potential recommendation / override: (None, or specify BCP-47 tag like xx-Latn / xx-Cyrl)
- Justification:
`
}));

const results = await runs.all(tasks);
return results.map(r => ({ key: r.key, output: r.output }));
