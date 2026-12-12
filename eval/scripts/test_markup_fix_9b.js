const http = require('http');

async function test(prompt, model = "index-translate:9b") {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      model: model,
      prompt: prompt,
      stream: false,
      options: { temperature: 0.0, num_predict: 256, num_ctx: 2048 }
    });
    const req = http.request({
      hostname: "192.168.178.41", port: 11434, path: "/api/generate", method: "POST",
      headers: { "Content-Type": "application/json" }, timeout: 30000
    }, res => {
      let d = ""; res.on("data", c => d += c);
      res.on("end", () => resolve(JSON.parse(d).response));
    });
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

(async () => {
  const p = `<|im_start|>system
You are a professional mobile application localization engine.
Translate from English to Finnish (fi).
Return only the translated text with zero commentary, preamble, or explanation.
Preserve all format specifiers and template variables (e.g., %s, %d, %1$s, %.1f, %.2f, %d%%, {username}, {orderId}) exactly in their original ASCII form.
Preserve all XML/HTML/XLIFF markup tags (e.g., <b>, </b>, <a href="...">, </a>, <xliff:g id="...">, </xliff:g>) and attributes exactly around corresponding words. Never strip or alter HTML tags. Every opened tag like <a href="..."> must have its complete closing tag </a>.
In pricing strings (such as $%s), strictly preserve the full format specifier (%s) and currency symbol intact.
Language-specific instructions: Translate into natural Finnish for mobile user interfaces. Use concise imperative or infinitive forms for action buttons. Maintain compound noun orthography. Keep format specifiers intact.<|im_end|>
<|im_start|>user
Text: $%s / month, cancel anytime<|im_end|>
<|im_start|>assistant
<think>
</think>
`;

  const r = await test(p, "index-translate:9b");
  console.log("Index 9B pricing result:", JSON.stringify(r));

  const pLink = `<|im_start|>system
You are a professional mobile application localization engine.
Translate from English to Finnish (fi).
Return only the translated text with zero commentary, preamble, or explanation.
Preserve all format specifiers and template variables exactly in their original ASCII form.
Preserve all XML/HTML/XLIFF markup tags (e.g., <b>, </b>, <a href="...">, </a>, <xliff:g id="...">, </xliff:g>) and attributes exactly around corresponding words. Never strip or alter HTML tags. Every opened tag like <a href="..."> must have its complete closing tag </a>.
Language-specific instructions: Translate into natural Finnish for mobile user interfaces.<|im_end|>
<|im_start|>user
Text: Need help? <a href="%s">Contact support</a><|im_end|>
<|im_start|>assistant
<think>
</think>
`;

  const rLink = await test(pLink, "index-translate:9b");
  console.log("Index 9B link result:", JSON.stringify(rLink));
})();
