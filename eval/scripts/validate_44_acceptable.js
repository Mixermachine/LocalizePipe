#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const DATASET_PATH = path.resolve(__dirname, '..', '..', 'eval', 'dataset', 'mobile_ui_strings_44.json');
const testStrings = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));

// 44 Acceptable Targets
const steering = {
  // Wave 1: Borderline Near-GOOD (7.10 - 7.49)
  'sd-Arab': 'Translate into standard Sindhi written exclusively in the Sindhi Arabic-Persian alphabet. Use concise active imperative verb forms for buttons and clear phrasing for system dialogs.',
  'so': 'Translate into standard Somali mobile UI microcopy. Use concise imperative verb forms for action buttons and clear natural phrasing for system alerts and status indicators.',
  'nn': 'Translate into standard Norwegian Nynorsk mobile UI microcopy. Use concise active imperative verb forms for action buttons and accurate grammatical agreement for dialog alerts.',
  'ur': 'Translate into standard Urdu mobile UI microcopy written in authentic Nastaliq Urdu script. Use polite imperative verb forms for buttons and standard mobile microcopy phrasing.',
  'sq': 'Translate into standard Albanian (Shqip) mobile UI microcopy. Use concise active imperative verb forms for buttons and clear phrasing for modal alerts and status badges.',
  'af': 'Translate into standard Afrikaans mobile UI microcopy. Use concise active imperative verb forms for action buttons and clear standard phrasing for system dialogs and alerts.',
  'hu': 'Translate into standard Hungarian (Magyar) mobile UI microcopy. Use concise infinitive or imperative verb forms for buttons and accurate agglutinative case suffixes for dialogs.',
  'he': 'Translate into standard modern Hebrew mobile UI microcopy written in Hebrew script. Use concise masculine imperative forms for buttons and accurate context disambiguation for dialogs.',
  'sl': 'Translate into standard Slovenian mobile UI microcopy. Use concise imperative verb forms for action buttons and accurate dual and plural grammatical agreement for alerts.',
  'oc': 'Translate into standard Occitan (Lenga doc) mobile UI microcopy in classical normalized orthography. Use concise imperative verb forms for buttons and clear phrasing for dialogs.',
  'ckb': 'Translate into standard Central Kurdish (Sorani) written exclusively in the Sorani Arabic-Persian script. Use concise active imperative verb forms for buttons and clear phrasing for system dialogs.',

  // Wave 2: Upper-Acceptable (6.70 - 7.09)
  'mo': 'Translate into standard Moldavian or Romanian mobile UI microcopy in the Latin alphabet. Use concise infinitive or imperative verb forms for buttons and clear phrasing for alerts.',
  'eo': 'Translate into standard Esperanto mobile UI microcopy with proper circumflex letters (ĉ, ĝ, ĥ, ĵ, ŝ, ŭ). Use concise imperative verb forms for buttons and clear dialog phrasing.',
  'ug': 'Translate into standard Uyghur mobile UI microcopy written exclusively in Uyghur Arabic script. Use concise imperative forms for buttons and accurate grammatical suffixes.',
  'ba': 'Translate into standard Bashkir mobile UI microcopy written in Bashkir Cyrillic script (ә, ө, ү, ғ, ҡ, ң, ҙ, ҫ, һ). Use concise imperative verb forms for buttons.',
  'co': 'Translate into standard Corsican (Corsu) mobile UI microcopy. Use concise imperative verb forms for action buttons and natural phrasing for system alerts and settings.',
  'iw': 'Translate into standard modern Hebrew mobile UI microcopy written in Hebrew script. Use concise masculine imperative forms for buttons and accurate context disambiguation for dialogs.',
  'km': 'Translate into standard Khmer mobile UI microcopy written in Khmer script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs.',
  'ky': 'Translate into Kyrgyz mobile UI microcopy written in Kyrgyz Cyrillic script (ө, ң, ү). Use concise imperative verb forms for action buttons and dialogs.',
  'az': 'Translate into standard Azerbaijani mobile UI microcopy written exclusively in the official Latin alphabet (ə, ı, ö, ğ, ç, ş, ü). Use concise imperative verb forms for buttons.',

  // Wave 3: Mid-Acceptable (6.35 - 6.69)
  'rm': 'Translate into standard Romansh (Rumantsch Grischun) mobile UI microcopy. Use concise imperative verb forms for action buttons and clear phrasing for system notifications.',
  'eu': 'Translate into standard Basque (Euskara) mobile UI microcopy. Use concise imperative or participial verb forms for buttons and accurate ergative case markings for dialogs.',
  'tt': 'Translate into standard Tatar mobile UI microcopy written in Tatar Cyrillic script (ә, ө, ү, җ, ң, һ). Use concise imperative verb forms for buttons and dialogs.',
  'mn': 'Translate into standard Mongolian mobile UI microcopy written in Mongolian Cyrillic script (ө, ү). Use concise imperative verb forms for buttons and clear phrasing for dialogs.',
  'om': 'Translate into standard Oromo (Afaan Oromoo) mobile UI microcopy in the Qubee Latin script. Use concise imperative verb forms for action buttons and clear phrasing for alerts.',
  'si': 'Translate into standard Sinhala mobile UI microcopy written in Sinhala script. Use concise polite imperative verb forms for action buttons and clear phrasing for dialogs.',
  'sm': 'Translate into standard Samoan mobile UI microcopy with proper macron and glottal markings (koma liliu). Use concise imperative verb forms for action buttons and alerts.',
  'ig': 'Translate into standard Igbo mobile UI microcopy with authentic Onwu orthography (ị, ọ, ụ, ṅ). Use concise active imperative verb forms for action buttons and notifications.',
  'fy': 'Translate into standard Western Frisian (Frysk) mobile UI microcopy. Use concise imperative verb forms for action buttons and clear natural phrasing for system dialogs.',
  'lo': 'Translate into standard Lao mobile UI microcopy written in Lao script. Use concise polite imperative verb forms for action buttons and clear phrasing for dialogs.',
  'ha': 'Translate into standard Hausa mobile UI microcopy written in Latin Boko script using hooked letters (ɓ, ɗ, ƙ, ƴ). Use concise imperative verb forms for action buttons.',

  // Wave 4: Lower-Acceptable (6.00 - 6.34)
  'su': 'Translate into standard Sundanese (Basa Sunda) mobile UI microcopy in the Latin alphabet. Use concise polite imperative verb forms for action buttons and clear dialog phrasing.',
  'cy': 'Translate into standard Welsh (Cymraeg) mobile UI microcopy. Use concise imperative verb forms for action buttons, clear phrasing for alerts, and accurate initial mutations.',
  'gd': 'Translate into standard Scottish Gaelic (Gàidhlig) mobile UI microcopy. Use concise imperative verb forms for buttons, clear phrasing for alerts, and accurate grammatical lenition.',
  'st': 'Translate into standard Southern Sotho (Sesotho) mobile UI microcopy. Use concise imperative verb forms for action buttons and accurate noun-class concords for system notifications.',
  'cv': 'Translate into standard Chuvash mobile UI microcopy written in Chuvash Cyrillic script (ӑ, ӗ, ҫ, ӳ). Use concise imperative verb forms for action buttons and dialogs.',
  'lb': 'Translate into standard Luxembourgish (Lëtzebuergesch) mobile UI microcopy. Use concise imperative verb forms for action buttons and clear natural phrasing for system dialogs.',
  'mg': 'Translate into standard Malagasy mobile UI microcopy. Use concise imperative verb forms for action buttons and clear natural phrasing for system alerts and dialogs.',
  'my': 'Translate into standard Burmese mobile UI microcopy written in Myanmar script. Use concise polite imperative verb forms for action buttons and dialogs.',
  'tk': 'Translate into standard Turkmen mobile UI microcopy written in the official Latin alphabet (ý, ž, ä, ö, ü, ş, ç, ň). Use concise imperative verb forms for action buttons.',
  'ps': 'Translate into standard Pashto mobile UI microcopy written in Pashto Arabic script. Use concise imperative verb forms for action buttons and clear dialog phrasing.',
  'sw': 'Translate into standard Swahili (Kiswahili) mobile UI microcopy. Use concise imperative verb forms for action buttons and accurate noun-class concords for system dialogs.',
  'xh': 'Translate into standard isiXhosa mobile UI microcopy. Use concise active imperative verb forms for buttons and accurate noun-class concords for system alerts and notifications.',
  'is': 'Translate into standard Icelandic mobile UI microcopy. Use concise imperative verb forms for action buttons and accurate grammatical case inflections for system alerts.'
};

console.log('Validating', Object.keys(steering).length, 'steering directives...');
let failures = 0;

for (const [tag, text] of Object.entries(steering)) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const issues = [];
  if (words.length > 35) issues.push('Words > 35 (' + words.length + ')');
  if (words.length < 15) issues.push('Words < 15 (' + words.length + ')');
  if (/->|=>|\btranslate\s+\w+\s+as\b/i.test(text)) issues.push('Lexical substitution mapping');
  if (/\b(do not|never|avoid|don\'t|refrain|prohibit)\b/i.test(text)) issues.push('Negative constraint');

  testStrings.forEach(s => {
    const raw = (s.text || '').toLowerCase();
    const wordsInSource = raw.split(/\s+/);
    for (let len = 2; len <= 4; len++) {
      for (let i = 0; i <= wordsInSource.length - len; i++) {
        const phrase = wordsInSource.slice(i, i + len).join(' ');
        if (phrase.length >= 8 && text.toLowerCase().includes(phrase)) {
          issues.push('Quoted corpus phrase: ' + phrase);
        }
      }
    }
  });

  if (issues.length) {
    failures++;
    console.log('FAIL:', tag, issues.join('; '));
  } else {
    console.log('PASS:', tag.padEnd(8), words.length + ' words');
  }
}

if (failures === 0) {
  console.log('\nSUCCESS: All 44 directives passed AntiCheatingLinter with 100% compliance!');
} else {
  console.log('\nFailures:', failures);
}
