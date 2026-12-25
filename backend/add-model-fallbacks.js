// Run from the backend folder:  node add-model-fallbacks.js
// Adds newer models as fallbacks. Existing models stay first.
// All-or-nothing: if any anchor does not match exactly once, nothing is written.
const fs = require("fs");
const FILE = process.argv[2] || "src/services/aiService.js";

const original = fs.readFileSync(FILE, "utf8");
if (original.includes("GEMINI_FALLBACK_MODEL")) {
  console.log("Already patched. Nothing to do.");
  process.exit(0);
}
let code = original.replace(/\r\n/g, "\n");

const edit = (anchor, build) => {
  const pattern = anchor
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+");
  const found = code.match(new RegExp(pattern, "g")) || [];
  if (found.length !== 1) {
    console.error(
      `ABORTED, file unchanged. ${found.length} matches for:\n${anchor}`,
    );
    process.exit(1);
  }
  code = code.replace(new RegExp(pattern), (m) => build(m));
};
const after = (anchor, extra) => edit(anchor, (m) => `${m}\n${extra}`);
const swap = (anchor, from, to) =>
  edit(anchor, (m) => m.replace(from, () => to));

// 1. New model names (can be overridden with environment variables)
after(
  `const GEMINI_MODEL = "gemini-2.0-flash";`,
  `const GEMINI_FALLBACK_MODEL =\n  process.env.GEMINI_FALLBACK_MODEL || "gemini-3.6-flash";`,
);
after(
  `const GROQ_VISION_MODEL = "meta-llama/llama-4-scout-17b-16e-instruct";`,
  `const GROQ_VISION_FALLBACK_MODEL =\n  process.env.GROQ_VISION_FALLBACK_MODEL || "qwen/qwen3.8-27b";`,
);
after(
  `const DEEPSEEK_MODEL = "deepseek-chat";`,
  `const DEEPSEEK_FALLBACK_MODEL =\n  process.env.DEEPSEEK_FALLBACK_MODEL || "deepseek-flash";`,
);

// 2. Let the callers accept a model; the default is the existing one
for (const [fn, def] of [
  ["callGemini", "GEMINI_MODEL"],
  ["callDeepSeek", "DEEPSEEK_MODEL"],
]) {
  swap(
    `const ${fn} = async (
  prompt,
  systemInstruction = SYSTEM_CONTEXT,
  history = [],
) => {`,
    "history = [],",
    `history = [],\n  model = ${def},`,
  );
}
swap(
  `model: GEMINI_MODEL, config: { systemInstruction, maxOutputTokens: 4096 },`,
  "GEMINI_MODEL",
  "model",
);
swap(`model: DEEPSEEK_MODEL,`, "DEEPSEEK_MODEL", "model");

for (const [fn, def] of [
  ["callGeminiVision", "GEMINI_MODEL"],
  ["callGroqVision", "GROQ_VISION_MODEL"],
]) {
  swap(
    `const ${fn} = async (base64Data, mimeType, prompt) => {`,
    "prompt)",
    `prompt, model = ${def})`,
  );
}
swap(`model: GEMINI_MODEL, contents: [`, "GEMINI_MODEL", "model");
swap(`model: GROQ_VISION_MODEL,`, "GROQ_VISION_MODEL", "model");
swap(
  `temperature: 0.2, max_tokens: 1024,`,
  "1024",
  "model === GROQ_VISION_MODEL ? 1024 : 4096",
);
// The newer Groq model may print its reasoning first; remove it before JSON parsing
swap(
  `text: response.choices[0]?.message?.content || "",`,
  `|| "",`,
  `?.replace(/<think>[\\s\\S]*?<\\/think>/g, "") || "",`,
);

// 3. Text chain: each newer model runs right after its older one
after(
  `fn: callGemini, },`,
  `    {
      name: "gemini-fallback",
      ready: geminiInitialized && geminiClient,
      fn: (p, s, h) => callGemini(p, s, h, GEMINI_FALLBACK_MODEL),
    },`,
);
after(
  `fn: callDeepSeek, },`,
  `    {
      name: "deepseek-fallback",
      ready: deepseekInitialized,
      fn: (p, s, h) => callDeepSeek(p, s, h, DEEPSEEK_FALLBACK_MODEL),
    },`,
);

// 4. Vision chain
after(
  `fn: callGeminiVision, },`,
  `      {
        name: "gemini-fallback",
        ready: geminiInitialized && geminiClient,
        fn: (d, t, p) => callGeminiVision(d, t, p, GEMINI_FALLBACK_MODEL),
      },`,
);
after(
  `fn: callGroqVision, },`,
  `      {
        name: "groq-fallback",
        ready: groqInitialized && groqClient,
        fn: (d, t, p) => callGroqVision(d, t, p, GROQ_VISION_FALLBACK_MODEL),
      },`,
);

// 5. Chatbot tool calling: try the old Gemini model, then the new one
swap(
  `if (geminiInitialized && geminiClient) { try { const tools`,
  "if (geminiInitialized && geminiClient) {",
  `for (const geminiModel of geminiInitialized && geminiClient
      ? [GEMINI_MODEL, GEMINI_FALLBACK_MODEL]
      : []) {`,
);
swap(`model: GEMINI_MODEL, config: {`, "GEMINI_MODEL", "geminiModel");
// Newer Gemini models need the call id and no extra text beside tool results
swap(
  `const parts = [{ text: "Tool results:" }];`,
  `[{ text: "Tool results:" }]`,
  `geminiModel === GEMINI_MODEL ? [{ text: "Tool results:" }] : []`,
);
after(
  `functionResponse: {`,
  `                ...(call.id ? { id: call.id } : {}),`,
);

fs.writeFileSync(
  FILE,
  original.includes("\r\n") ? code.replace(/\n/g, "\r\n") : code,
);
console.log("Patched", FILE);
