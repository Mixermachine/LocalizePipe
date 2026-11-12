const fs = require('fs');

const data = JSON.parse(fs.readFileSync('.pi/eval_dataset/custom_steering_instructions.json', 'utf8'));

const sanitizedInstructions = {
  "zh-TW": "Translate strictly into standard Traditional Chinese for Taiwan (繁體中文/正體字). All output must be written exclusively in Traditional Chinese characters. Do not use any Simplified Chinese characters under any circumstances. Maintain concise and natural mobile user interface phrasing.",
  
  "ar": "Translate into Modern Standard Arabic suited for mobile app interfaces. Maintain natural right-to-left UI phrasing. For action buttons, use concise imperative or verbal noun forms. Keep all technical format specifiers (%s, %.1f) and ICU syntax keywords (#, count, plural, one, other) strictly in their original Latin ASCII form. Never append placeholders to strings that do not contain them in the source text.",
  
  "ar-EG": "Translate into Modern Standard Arabic appropriate for Egyptian and regional mobile users. Maintain standard right-to-left phrasing and professional mobile microcopy. Keep all format specifiers (%s, %.1f) and ICU syntax keywords strictly in Latin ASCII.",
  
  "ar-MA": "Translate into Modern Standard Arabic appropriate for North African mobile users. Use standard Arabic UI terms rather than French loanwords. Keep all format specifiers (%s, %.1f) and ICU syntax keywords (#, count, plural, one, other) strictly in their original Latin ASCII form.",
  
  "he": "Translate into natural contemporary Hebrew suited for mobile application microcopy. Use standard concise terminology for action buttons and alerts. Keep all HTML tags (<b>, </b>) wrapped around the exact corresponding Hebrew words without dropping or altering the tags. Keep all technical format tokens (%s, %d) in Latin ASCII.",
  
  "iw": "Translate into natural contemporary Hebrew suited for mobile application microcopy. Use standard concise terminology for action buttons and alerts. Keep all HTML tags (<b>, </b>) wrapped around the exact corresponding Hebrew words without dropping or altering the tags. Keep all technical format tokens (%s, %d) in Latin ASCII.",
  
  "hu": "Translate into natural Hungarian for mobile applications. Maintain standard UI microcopy conventions. When translating strings with format specifiers like %s or %.1f, keep the exact %s and %.1f format tokens unchanged in the output. Attach proper Hungarian vowel-harmony case suffixes directly to the specifiers where required by grammar.",
  
  "fi": "Translate into natural, idiomatic Finnish for mobile applications. Use standard concise infinitive or imperative forms for action buttons. Maintain standard compound noun rules. Keep all format tokens (%s, %.1f) and HTML tags intact exactly as formatted in the source.",
  
  "uz-Latn": "Translate into standard Uzbek written exclusively in the official Latin alphabet using standard modified letters (oʻ, gʻ, sh, ch). Write all natural text in Latin script; never use Cyrillic letters. Use natural mobile UI terminology. Do not alter ASCII format tokens (%s, %.1f).",
  
  "cnr-Latn": "Translate into standard Montenegrin (South Slavic language) using the 30-letter Latin alphabet. Use natural Montenegrin Ijekavian forms. Maintain concise, idiomatic mobile microcopy for buttons, dialogs, and notifications. Keep format specifiers intact.",
  
  "cnr-Cyrl": "Translate into standard Montenegrin using the Cyrillic alphabet. Use natural Montenegrin Ijekavian forms. Write all natural text in Cyrillic letters. Keep all technical format specifiers (%s, %.1f) and markup tags in Latin ASCII.",
  
  "sr-Cyrl": "Translate into standard Serbian written exclusively in the Serbian Cyrillic alphabet (азбука). Use standard Ekavian vocabulary and syntax common in Serbia. Write all natural text in Cyrillic; do not use Latin letters. Keep all technical format specifiers (%s, %d, %.1f) and markup tags strictly in Latin ASCII.",
  
  "tk-Latn": "Translate into standard Turkmen in the official Latin alphabet (ý, ž, ä, ö, ü, ş, ç, ň). Use clear, authentic Turkmen mobile terminology. Write all natural text in Latin script. Keep ASCII format tokens (%s, %.1f) intact.",
  
  "ku-Latn": "Translate into Northern Kurdish (Kurmanji) written in the Latin alphabet (Hawar script: ç, ê, î, ş, û). Use standard Kurmanji terminology for mobile app buttons, dialogs, and status badges. Write all natural text in Latin script.",
  
  "crh-Latn": "Translate into Crimean Tatar (Qırımtatar tili) written in the official Latin alphabet (ñ, ç, ş, ğ, ı, ö, ü). Use standard Crimean Tatar terminology for mobile interfaces. Write all natural text in Latin script.",
  
  "co": "Translate into Corsican (corsu, Italo-Romance language of Corsica) written in standard Latin orthography. Use natural Corsican mobile microcopy for buttons, dialogs, and status messages. Keep format tokens intact.",
  
  "et": "Translate into natural Estonian for mobile applications using standard orthography (ä, ö, ü, õ). Use standard concise UI actions. Ensure complete sentence structures and natural case inflection. Keep format specifiers intact.",
  
  "af": "Translate into clear, natural Afrikaans suited for mobile app user interfaces. Use standard concise microcopy. Maintain grammatical agreement and natural phrasing.",
  
  "az": "Translate into standard Azerbaijani written in the official Latin alphabet (ə, ı, ö, ü, ç, ş, ğ). Use concise, standard mobile UI microcopy. Write all natural text in Latin script.",
  
  "ba": "Translate into Bashkir (Turkic language) using the Bashkir Cyrillic alphabet (using specific letters ғ, ҡ, ң, ө, ү, һ, ҙ, ҫ, ә). Use standard Bashkir mobile microcopy for buttons, labels, and alerts. Write all natural language in Cyrillic. Keep format tokens (%s, %.1f) in Latin ASCII.",
  
  "ckb": "Translate into Central Kurdish (Sorani) written in the modified Arabic script right-to-left. Use natural Sorani terms for mobile application interfaces. Keep format specifiers in Latin ASCII.",
  
  "gl": "Translate into natural Galician (galego) for mobile applications. Use standard Galician UI terminology. Ensure natural phrasing and correct gender agreement.",
  
  "sk": "Translate into natural Slovak for mobile user interfaces. Use standard concise mobile microcopy. Ensure natural case endings and proper agreement across UI alerts.",
  
  "sl": "Translate into natural Slovenian for mobile user interfaces. Use standard concise actions. Keep format tokens (%s, %.1f) exactly as formatted.",
  
  "lv": "Translate into natural Latvian for mobile user interfaces. Use standard concise terminology. Ensure proper noun and adjective agreement in notification dialogs.",
  
  "nn": "Translate into authentic Norwegian Nynorsk for mobile applications. Use standard Nynorsk vocabulary and morphological forms. Maintain concise, idiomatic phrasing.",
  
  "sr-ME": "Translate into standard Latin script as used in Montenegro. Use natural Ijekavian forms. Maintain concise, professional mobile application microcopy.",
  
  "be": "Translate into standard Belarusian written in the Cyrillic alphabet (using specific letters ў and і). Use standard Belarusian terminology for mobile user interfaces. Write all natural text in Cyrillic letters.",
  
  "bg": "Translate into contemporary Bulgarian written in the Cyrillic alphabet. Use standard Bulgarian terminology for mobile buttons, dialogs, and alerts. Write all natural language in Cyrillic letters.",
  
  "bn": "Translate into standard Bengali written in the Bengali script. Use natural phrasing for mobile buttons and alerts. Keep format tokens (%s, %.1f) and ICU keywords (#, count) in Latin ASCII.",
  
  "eo": "Translate into standard Esperanto using circumflex letters (ĉ, ĝ, ĥ, ĵ, ŝ, ŭ). Use concise infinitive verb forms for action buttons. Maintain natural, unambiguous microcopy.",
  
  "ug": "Translate into standard Uyghur written in the Arabic-based Uyghur script (Uyghur Ereb Yéziqi) right-to-left. Use standard mobile UI microcopy for actions, buttons, and alerts. Keep all technical format specifiers (%s, %.1f) in Latin ASCII.",
  
  "ur": "Translate into natural contemporary Urdu written in the Nastaliq / Arabic script right-to-left. Use standard mobile UI terminology for actions and dialogs. Keep format specifiers in Latin ASCII.",
  
  "ta": "Translate into natural standard Tamil written in the Tamil script. Use clear, concise terminology for mobile action buttons and dialogs. Keep all technical format tokens (%s, %.1f) in Latin ASCII."
};

let count = 0;
for (const [tag, cleanInst] of Object.entries(sanitizedInstructions)) {
  if (data[tag]) {
    data[tag].instruction = cleanInst;
    count++;
  }
}

fs.writeFileSync('.pi/eval_dataset/custom_steering_instructions.json', JSON.stringify(data, null, 2), 'utf8');
console.log(`Sanitized ${count} instructions. Total instructions in dataset: ${Object.keys(data).length}`);
