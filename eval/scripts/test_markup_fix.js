const http = require('http');

async function test(prompt) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      model: "translategemma:12b",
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
  // Test 1: legal_terms_html
  console.log("=== Testing legal_terms_html ===");
  const p1 = `You are a professional mobile application localization engine.
Translate from English to Finnish (fi).
Return only the translated text with zero commentary, preamble, or explanation.
Preserve all format specifiers and template variables exactly in their original ASCII form.
Preserve all HTML/XML markup tags (e.g., <b>, </b>, <a href="...">, </a>) and attributes exactly around corresponding translated words. Never remove or strip HTML markup tags.
Language-specific instructions: Translate into natural Finnish for mobile user interfaces. Maintain all HTML tags intact around corresponding Finnish words.

Text: By continuing, you agree to our <b>Terms of Service</b> and <b>Privacy Policy</b>.`;

  const r1 = await test(p1);
  console.log("Result 1:", JSON.stringify(r1));

  // Test 2: markup_inline_link
  console.log("\n=== Testing markup_inline_link ===");
  const p2 = `You are a professional mobile application localization engine.
Translate from English to Finnish (fi).
Return only the translated text with zero commentary, preamble, or explanation.
Preserve all format specifiers and template variables exactly in their original ASCII form.
Preserve all HTML/XML markup tags (e.g., <b>, </b>, <a href="...">, </a>) and attributes exactly around corresponding translated words. Every opened tag like <a href="..."> must have its complete closing tag </a>.
Language-specific instructions: Translate into natural Finnish for mobile user interfaces. Ensure all HTML anchor tags are fully closed with </a>.

Text: Need help? <a href="%s">Contact support</a>`;

  const r2 = await test(p2);
  console.log("Result 2:", JSON.stringify(r2));
})();
