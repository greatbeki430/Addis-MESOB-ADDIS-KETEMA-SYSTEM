// backend/src/services/aiService.js
// Core AI Service — internal staff tool for Addis MESOB
// Supports: Gemini (primary) → Groq (fallback 1) → Cohere (fallback 2) → DeepSeek (fallback 3)
// SDK: @google/genai, groq-sdk, cohere-ai (v2 chat API), DeepSeek via plain fetch (OpenAI-compatible)

const { GoogleGenAI } = require("@google/genai");
const { Groq } = require("groq-sdk");
const { CohereClientV2 } = require("cohere-ai");

// ============================================================
// PROVIDER CONFIGURATION
// ============================================================
const PROVIDERS = {
  GEMINI: "gemini",
  GROQ: "groq",
  COHERE: "cohere",
  DEEPSEEK: "deepseek",
};

// ============================================================
// TIMEOUT CONFIGURATION
// ============================================================
const AI_TIMEOUT_MS = 120000; // 120 seconds — Amharic generation needs more headroom
const VISION_TIMEOUT_MS = 30000; // 30 seconds for vision

// ============================================================
// SMALL UTILITY — hard timeout wrapper
// ============================================================
const withTimeout = (promise, ms = AI_TIMEOUT_MS, label = "AI request") => {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      const err = new Error(`${label} timed out after ${ms}ms`);
      err.code = "AI_TIMEOUT";
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() =>
    clearTimeout(timeoutId),
  );
};

// ============================================================
// RETRY MECHANISM
// ============================================================
const isRetryableAIError = (error) => {
  const status =
    error?.status ?? error?.response?.status ?? error?.statusCode ?? null;

  if (error?.code === "AI_TIMEOUT" || error?.code === "AI_NETWORK_ERROR") {
    return true;
  }

  if (status === 408 || status === 425 || status === 429) {
    return true;
  }

  if (status >= 500 && status <= 599) {
    return true;
  }

  return false;
};

const withRetry = async (fn, maxAttempts = 2, delay = 1000) => {
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      const retryable = isRetryableAIError(error);

      console.warn(
        `[aiService] Attempt ${attempt}/${maxAttempts} failed: ${
          error?.code || "AI_ERROR"
        }`,
      );

      if (!retryable || attempt === maxAttempts) {
        throw error;
      }

      await new Promise((resolve) => setTimeout(resolve, delay * attempt));
    }
  }

  throw lastError;
};

// ============================================================
// CLIENT INITIALIZATION
// ============================================================

// ─── Gemini ────────────────────────────────────────────────────
let geminiClient = null;
let geminiInitialized = false;
const GEMINI_KEY = (process.env.GEMINI_API_KEY || "").trim();

if (!GEMINI_KEY) {
  console.error("[aiService] ❌ GEMINI_API_KEY is not set.");
} else {
  try {
    geminiClient = new GoogleGenAI({ apiKey: GEMINI_KEY });
    geminiInitialized = true;
    console.log("[aiService] Gemini client initialized.");
  } catch (e) {
    console.error("[aiService] ❌ Gemini init failed:", e.message);
  }
}
const GEMINI_MODEL = "gemini-2.0-flash";
const GEMINI_FALLBACK_MODEL =
  process.env.GEMINI_FALLBACK_MODEL || "gemini-3.6-flash";

// ─── Groq ──────────────────────────────────────────────────────
let groqClient = null;
let groqInitialized = false;
const GROQ_KEY = (process.env.GROQ_API_KEY || "").trim();

if (!GROQ_KEY) {
  console.warn(
    "[aiService] ⚠️ GROQ_API_KEY is not set. Groq fallback disabled.",
  );
} else {
  try {
    groqClient = new Groq({ apiKey: GROQ_KEY });
    groqInitialized = true;
    console.log("[aiService] Groq client initialized.");
  } catch (e) {
    console.error("[aiService] ❌ Groq init failed:", e.message);
  }
}
const GROQ_MODEL = "openai/gpt-oss-120b";
const GROQ_VISION_MODEL = "meta-llama/llama-4-scout-17b-16e-instruct";
const GROQ_VISION_FALLBACK_MODEL =
  process.env.GROQ_VISION_FALLBACK_MODEL || "qwen/qwen3.8-27b";

// ─── Cohere ────────────────────────────────────────────────────
let cohereClient = null;
let cohereInitialized = false;
const COHERE_KEY = (process.env.COHERE_API_KEY || "").trim();

if (!COHERE_KEY) {
  console.warn(
    "[aiService] ⚠️ COHERE_API_KEY is not set. Cohere fallback disabled.",
  );
} else {
  try {
    cohereClient = new CohereClientV2({ token: COHERE_KEY });
    cohereInitialized = true;
    console.log("[aiService] Cohere client initialized.");
  } catch (e) {
    console.error("[aiService] ❌ Cohere init failed:", e.message);
  }
}
const COHERE_MODEL = "command-r-08-2024";

// ─── DeepSeek ──────────────────────────────────────────────────
let deepseekInitialized = false;
const DEEPSEEK_KEY = (process.env.DEEPSEEK_API_KEY || "").trim();
const DEEPSEEK_BASE_URL = "https://api.deepseek.com/chat/completions";
const DEEPSEEK_MODEL = "deepseek-chat";
const DEEPSEEK_FALLBACK_MODEL =
  process.env.DEEPSEEK_FALLBACK_MODEL || "deepseek-flash";

if (!DEEPSEEK_KEY) {
  console.warn(
    "[aiService] ⚠️ DEEPSEEK_API_KEY is not set. DeepSeek fallback disabled.",
  );
} else {
  deepseekInitialized = true;
  console.log("[aiService] DeepSeek configured.");
}

// ============================================================
// ERROR NORMALIZER
// ============================================================
const normalizeAIError = (err, provider = "unknown") => {
  const status =
    err?.status ?? err?.response?.status ?? err?.statusCode ?? null;
  const raw = err?.message ?? String(err);

  let code = "AI_UNKNOWN_ERROR";
  let message = raw;

  if (err?.code === "AI_TIMEOUT") {
    code = "AI_TIMEOUT";
    message = raw;
  } else if (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|unauthe|invalid.*key|api.?key.*invalid|access.*denied/i.test(
      raw,
    )
  ) {
    code = "AI_AUTH_ERROR";
    message = `Authentication failed for ${provider}. Check your API key.`;
  } else if (
    status === 429 ||
    /RESOURCE_EXHAUSTED|rate.?limit|quota|too many requests/i.test(raw)
  ) {
    code = "AI_RATE_LIMIT";
    message = `Rate limit or quota exceeded for ${provider}.`;
  } else if (status === 404 || /model.*not.*found|404/i.test(raw)) {
    code = "AI_MODEL_NOT_FOUND";
    message = `Model not found for ${provider}.`;
  } else if (/network|ECONNRESET|ENOTFOUND|ETIMEDOUT|fetch.?fail/i.test(raw)) {
    code = "AI_NETWORK_ERROR";
    message = `Network error connecting to ${provider}.`;
  }

  const normalized = new Error(message);
  normalized.code = code;
  normalized.status = status;
  normalized.provider = provider;
  normalized.cause = err;
  return normalized;
};

// ============================================================
// SYSTEM CONTEXT
// ============================================================
const SYSTEM_CONTEXT = `You are MESOB Assistant, an AI assistant embedded in the internal staff management platform for Addis MESOB (Addis Ketema Sub-City Administration).

IMPORTANT - CORRECT SYSTEM INFORMATION:

1. DEVELOPERS: This system was developed by Gezahegn Bekele and Bayisa Bekele from the Addis Ketema Branch Addis MESOB IT Department. There is NO external vendor.

2. SCOPE: This platform is for ALL Addis MESOB employees across ALL branches:
   - Employees, Team Leaders, Managers, Admins, Super Admins

3. PURPOSE: The system streamlines daily reporting, evaluations, peer-forum documentation, and general organizational management - NOT just CRRSA documents.

4. BRANCHES: Currently deployed at Addis Ketema Branch, but designed to be distributed to all Addis MESOB branches.

5. TECH STACK (actual):
   - Frontend: React.js with Vite
   - Backend: Node.js with Express.js
   - Database: MongoDB
   - Deployment: Vercel (frontend) and Render.com (backend)
   - Architecture: MERN stack

6. DEPARTMENTS MANAGED (CRRSA departments):
   - Revenue (ገቢዎች) - Tax collection, business licensing, fee payments
   - Civil Registry (ሲቪል ምዝገባ) - Birth/death certificates, marriage, family cards, ID
   - Labor & Skills (ስራና ክህሎት) - Work permits, vocational training, unemployment benefits
   - Housing (ቤቶች) - Home ownership, rental contracts, housing subsidies
   - Traffic (ትራፊክ) - Traffic fines, driver-license renewal, vehicle registration
   - Transport (አሽ/ተሽ) - Public-transport licensing, fleet management, logistics
   - Investment (ኢንቨስትመንት) - Investment permits, business-incubation, foreign investment
   - Construction (ግንባታ) - Building permits, safety inspections, zoning
   - Land (መሬት) - Land title registration, cadastral mapping, land-use certificates
   - Planning (ፕላን) - Urban development, zoning regulations, master plans

7. SYSTEM PAGES:
   - /dashboard: Overview stats, AI digest, department charts
   - /forum: Peer Forum Report - attendance, topics, agreements, gaps
   - /evaluation: Score team members on 5 criteria, rankings, PDF export
   - /report: Daily Report - log services per department
   - /services: Browse CRRSA service catalogue
   - /analytics: Generate Excel/PDF/Word reports
   - /documents: Document Vault - upload, search, download
   - /users: User management (admin only)
   - /teams: Team management (superadmin only)

CONTACT: For technical inquiries, contact the Addis Ketema Branch IT Department directly.

Always respond in the same language the user writes in (Amharic or English). Be concise, professional, and helpful. For Amharic, use proper Ethiopic script. Never invent vendor names, contacts, or technical details.`;

// ============================================================
// PROVIDER CALLERS
// ============================================================

// ─── Gemini Caller ────────────────────────────────────────────
const callGemini = async (
  prompt,
  systemInstruction = SYSTEM_CONTEXT,
  history = [],
  model = GEMINI_MODEL,
) => {
  if (!geminiInitialized || !geminiClient) {
    throw new Error("Gemini client not initialized");
  }

  try {
    const geminiHistory = history.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

    const chat = geminiClient.chats.create({
      model: model,
      config: { systemInstruction, maxOutputTokens: 4096 },
      history: geminiHistory,
    });

    const response = await chat.sendMessage({ message: prompt });
    const geminiFinish = response.candidates?.[0]?.finishReason;
    if (geminiFinish === "MAX_TOKENS") {
      console.warn("[aiService] ⚠️ Gemini response truncated by max_tokens");
    }
    return {
      text: response.text,
      provider: PROVIDERS.GEMINI,
      truncated: geminiFinish === "MAX_TOKENS",
    };
  } catch (err) {
    throw normalizeAIError(err, PROVIDERS.GEMINI);
  }
};

// ─── Groq Caller ──────────────────────────────────────────────
const callGroq = async (
  prompt,
  systemInstruction = SYSTEM_CONTEXT,
  history = [],
) => {
  if (!groqInitialized || !groqClient) {
    throw new Error("Groq client not initialized");
  }

  try {
    const response = await groqClient.chat.completions.create({
      model: GROQ_MODEL,
      messages: [
        { role: "system", content: systemInstruction },
        ...history.map((m) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          content: m.content,
        })),
        { role: "user", content: prompt },
      ],
      temperature: 0.7,
      max_tokens: 4096,
    });
    const groqChoice = response.choices[0];
    if (groqChoice?.finish_reason === "length") {
      console.warn("[aiService] ⚠️ Groq response truncated by max_tokens");
    }
    return {
      text: groqChoice?.message?.content || "",
      provider: PROVIDERS.GROQ,
      truncated: groqChoice?.finish_reason === "length",
    };
  } catch (err) {
    throw normalizeAIError(err, PROVIDERS.GROQ);
  }
};

// ─── Gemini Vision Caller ─────────────────────────────────────
const callGeminiVision = async (
  base64Data,
  mimeType,
  prompt,
  model = GEMINI_MODEL,
) => {
  if (!geminiInitialized || !geminiClient) {
    throw new Error("Gemini client not initialized");
  }
  try {
    const response = await withTimeout(
      geminiClient.models.generateContent({
        model: model,
        contents: [
          {
            role: "user",
            parts: [
              { text: prompt },
              { inlineData: { mimeType, data: base64Data } },
            ],
          },
        ],
        config: { systemInstruction: SYSTEM_CONTEXT },
      }),
      VISION_TIMEOUT_MS,
      "Gemini vision",
    );
    return { text: response.text, provider: PROVIDERS.GEMINI };
  } catch (err) {
    throw normalizeAIError(err, PROVIDERS.GEMINI);
  }
};

// ─── Groq Vision Caller ──────────────────────────────────────
const callGroqVision = async (
  base64Data,
  mimeType,
  prompt,
  model = GROQ_VISION_MODEL,
) => {
  if (!groqInitialized || !groqClient) {
    throw new Error("Groq client not initialized");
  }
  try {
    const response = await withTimeout(
      groqClient.chat.completions.create({
        model: model,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              {
                type: "image_url",
                image_url: { url: `data:${mimeType};base64,${base64Data}` },
              },
            ],
          },
        ],
        temperature: 0.2,
        max_tokens: model === GROQ_VISION_MODEL ? 1024 : 4096,
      }),
      VISION_TIMEOUT_MS,
      "Groq vision",
    );
    return {
      text:
        response.choices[0]?.message?.content?.replace(
          /<think>[\s\S]*?<\/think>/g,
          "",
        ) || "",
      provider: PROVIDERS.GROQ,
    };
  } catch (err) {
    throw normalizeAIError(err, PROVIDERS.GROQ);
  }
};

// ─── Cohere Caller ────────────────────────────────────────────
const callCohere = async (
  prompt,
  systemInstruction = SYSTEM_CONTEXT,
  history = [],
) => {
  if (!cohereInitialized || !cohereClient) {
    throw new Error("Cohere client not initialized");
  }

  try {
    const response = await cohereClient.chat({
      model: COHERE_MODEL,
      max_tokens: 4096,
      messages: [
        { role: "system", content: systemInstruction },
        ...history.map((m) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          content: m.content,
        })),
        { role: "user", content: prompt },
      ],
    });
    const text = response?.message?.content?.[0]?.text || "";
    if (response?.finishReason === "MAX_TOKENS") {
      console.warn("[aiService] ⚠️ Cohere response truncated by max_tokens");
    }
    return {
      text,
      provider: PROVIDERS.COHERE,
      truncated: response?.finishReason === "MAX_TOKENS",
    };
  } catch (err) {
    throw normalizeAIError(err, PROVIDERS.COHERE);
  }
};

// ─── DeepSeek Caller ──────────────────────────────────────────
const callDeepSeek = async (
  prompt,
  systemInstruction = SYSTEM_CONTEXT,
  history = [],
  model = DEEPSEEK_MODEL,
) => {
  if (!deepseekInitialized) {
    throw new Error("DeepSeek client not initialized");
  }

  try {
    const res = await fetch(DEEPSEEK_BASE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${DEEPSEEK_KEY}`,
      },
      body: JSON.stringify({
        model: model,
        messages: [
          { role: "system", content: systemInstruction },
          ...history.map((m) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: m.content,
          })),
          { role: "user", content: prompt },
        ],
        temperature: 0.7,
        max_tokens: 4096,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      const err = new Error(
        `DeepSeek API error ${res.status}: ${errBody.slice(0, 300)}`,
      );
      err.status = res.status;
      throw err;
    }

    const data = await res.json();
    const dsChoice = data?.choices?.[0];
    const text = dsChoice?.message?.content || "";
    if (dsChoice?.finish_reason === "length") {
      console.warn("[aiService] ⚠️ DeepSeek response truncated by max_tokens");
    }
    return {
      text,
      provider: PROVIDERS.DEEPSEEK,
      truncated: dsChoice?.finish_reason === "length",
    };
  } catch (err) {
    throw normalizeAIError(err, PROVIDERS.DEEPSEEK);
  }
};

// ============================================================
// MAIN GENERATE TEXT — Auto-fallback chain with retry
// Order: Gemini -> Groq -> Cohere -> DeepSeek
// ============================================================
const generateText = async (
  prompt,
  systemInstruction = SYSTEM_CONTEXT,
  history = [],
) => {
  const callers = [
    {
      name: PROVIDERS.GEMINI,
      ready: geminiInitialized && geminiClient,
      fn: callGemini,
    },
    {
      name: "gemini-fallback",
      ready: geminiInitialized && geminiClient,
      fn: (p, s, h) => callGemini(p, s, h, GEMINI_FALLBACK_MODEL),
    },
    {
      name: PROVIDERS.GROQ,
      ready: groqInitialized && groqClient,
      fn: callGroq,
    },
    {
      name: PROVIDERS.COHERE,
      ready: cohereInitialized && cohereClient,
      fn: callCohere,
    },
    {
      name: PROVIDERS.DEEPSEEK,
      ready: deepseekInitialized,
      fn: callDeepSeek,
    },
    {
      name: "deepseek-fallback",
      ready: deepseekInitialized,
      fn: (p, s, h) => callDeepSeek(p, s, h, DEEPSEEK_FALLBACK_MODEL),
    },
  ];

  const errors = [];
  let lastError = null;

  for (const provider of callers) {
    if (!provider.ready) continue;

    try {
      // ✅ Wrap with retry mechanism
      const result = await withRetry(
        () =>
          withTimeout(
            provider.fn(prompt, systemInstruction, history),
            AI_TIMEOUT_MS,
            `${provider.name} text generation`,
          ),
        2,
        1000,
      );
      if (errors.length > 0) {
        console.log(
          `[aiService] ✅ Used ${result.provider} (fallback after ${errors.length} failure(s))`,
        );
      } else {
        console.log(`[aiService] ✅ Used ${result.provider}`);
      }
      if (result.truncated) {
        console.warn(
          `[aiService] ⚠️ Final response from ${result.provider} was truncated by max_tokens`,
        );
      }
      generateText.lastProvider = result.provider;
      generateText.lastTruncated = !!result.truncated;
      return result.text;
    } catch (err) {
      console.warn(
        `[aiService] ${provider.name} failed: ${err.code || "AI_ERROR"}`,
      );
      errors.push({ provider: provider.name, error: err });
      lastError = err;
    }
  }

  console.error(
    "[aiService] ❌ All providers failed. Errors:",
    errors.map((e) => `${e.provider}:${e.error.code}`),
  );
  const finalError = new Error(
    "All configured AI providers are currently unavailable.",
  );
  finalError.code = "ALL_PROVIDERS_FAILED";
  finalError.errors = errors;
  throw finalError;
};

// ============================================================
// 1. DAILY REPORT INSIGHT
// ============================================================
const generateDailyInsight = async (reportData) => {
  const { date, entries, grandTotal, teamName } = reportData;

  const prompt = `Analyze this daily service report from ${teamName || "the team"} for ${date}:

Total customers served: ${grandTotal}
Service breakdown:
${entries.map((e) => `- ${e.dept} / ${e.service}: ${e.total} (${e.male}M / ${e.female}F)${e.notes ? ` — Note: ${e.notes}` : ""}`).join("\n")}

Provide:
1. 2-sentence executive summary of the day's performance
2. Top performing service/department
3. Any notable pattern or concern (flag if grandTotal < 10 as low activity)
4. One actionable recommendation for tomorrow

Under 150 words, plain text only.`;

  return generateText(prompt);
};

// ============================================================
// 2. EVALUATION NARRATIVE
// ============================================================

const generateEvaluationSummary = async (evaluationData) => {
  const {
    teamName,
    members,
    totalScores,
    comments,
    evaluatedBy,
    period,
    language,
  } = evaluationData;
  const topScorer = totalScores?.reduce(
    (best, m) => (m.total > (best?.total || 0) ? m : best),
    null,
  );

  // ✅ ENHANCED: More explicit instruction for Amharic to prevent truncation
  const targetLanguage = language === "en" ? "en" : "am";

  let languageInstruction;
  if (targetLanguage === "am") {
    languageInstruction = `
    ⚠️ CRITICAL INSTRUCTION FOR AMHARIC OUTPUT:
    - You MUST write the ENTIRE response in formal, professional Amharic (አማርኛ) using proper Ethiopic script.
    - The response MUST be COMPLETE with all 3 required paragraphs fully written.
    - Only people's names and department names may stay in their original form.
    - Do NOT switch to English mid-response.
    - Write complete, well-developed paragraphs. Do not pad for length —
      prioritize finishing all three sections cleanly over hitting a word count.
    - Write in a professional government report tone.
    - Do NOT mention that this was generated by AI.
    - Do NOT refer to yourself as an AI or assistant.
    `;
  } else {
    languageInstruction = `
    Write the entire narrative in English.
    - Professional government report tone.
    - Do NOT mention that this was generated by AI.
    - Do NOT refer to yourself as an AI or assistant.
    `;
  }

  const prompt = `${languageInstruction}

Write a complete professional performance evaluation narrative:

TEAM INFORMATION:
- Team Name: ${teamName}
- Period: ${period || "current period"}
- Evaluated By: ${evaluatedBy}
- Members: ${members?.join(", ") || "N/A"}

BEST PERFORMER:
- Name: ${topScorer?.member || topScorer?.name || "N/A"}
- Score: ${topScorer?.total || "N/A"} points

SCORES BREAKDOWN:
${totalScores?.map((m) => `  • ${m.member || m.name}: ${m.total} points`).join("\n") || "  • No scores available"}

FEEDBACK COMMENTS:
${
  Object.entries(comments || {})
    .slice(0, 5)
    .map(([k, v]) => `  • ${k}: ${v}`)
    .join("\n") || "  • No comments provided"
}

REQUIRED OUTPUT STRUCTURE:
Write 3 complete paragraphs (not bullet points):

1️⃣ Overall Team Performance Overview
   - Describe the overall performance of the team
   - Highlight key achievements and areas of strength

2️⃣ Strengths and Best Performer Recognition
   - Recognize the best performer(s)
   - Describe specific strengths demonstrated
   - Explain what made the top performer successful

3️⃣ Areas for Improvement and Recommendations
   - Identify areas needing improvement
   - Provide specific, actionable recommendations
   - Suggest resources or training that could help

IMPORTANT: Generate ALL THREE paragraphs completely, but keep each section
concise — 2-3 sentences is enough. Do not pad for length.`;

  // ✅ Use generateText which has timeout and retry logic
  let text = await generateText(prompt);

  // Only ። (Ethiopic full stop) and standard Latin terminators count as
  // "sentence complete". ፣ (Ethiopic comma) is a clause pause, not an
  // ending — treating it as one caused false "looks complete" reads.
  const endsCleanly = (str) => /[።.!?]["')\]]?\s*$/.test(str.trim());

  const MAX_CONTINUATION_ATTEMPTS = 3;
  let attempts = 0;

  while (
    (generateText.lastTruncated || !endsCleanly(text)) &&
    text.length > 50 &&
    attempts < MAX_CONTINUATION_ATTEMPTS
  ) {
    attempts++;
    console.warn(
      `[aiService] Evaluation summary appears truncated (attempt ${attempts}/${MAX_CONTINUATION_ATTEMPTS}) — requesting continuation`,
    );
    try {
      const continuation = await generateText(
        `Continue this ${targetLanguage === "am" ? "Amharic" : "English"} text exactly from where it stopped, completing the sentence and finishing the remaining content naturally. Do not repeat anything already written and do not add a new introduction:\n\n"""${text}"""`,
      );
      if (!continuation || continuation.trim().length === 0) break;
      text = `${text} ${continuation}`.trim();
    } catch (contErr) {
      console.warn(
        "[aiService] Continuation attempt failed, returning text so far:",
        contErr.message,
      );
      break;
    }
  }

  if (attempts >= MAX_CONTINUATION_ATTEMPTS && !endsCleanly(text)) {
    console.error(
      "[aiService] ⚠️ Evaluation summary still incomplete after max continuation attempts",
    );
  }

  return text;
};

// ============================================================
// 3. DASHBOARD DIGEST
// ============================================================
const digestCache = { key: null, text: null, expiresAt: 0 };
const DIGEST_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

const generateDashboardDigest = async (stats) => {
  const cacheKey = JSON.stringify({
    u: stats.totalUsers || 0,
    t: stats.activeTeams || 0,
    s: stats.totalServicesLogged || 0,
    e: stats.evaluationsCompleted || 0,
    d: stats.topDepartment || "N/A",
    p: stats.period || "this week",
  });

  const now = Date.now();
  if (digestCache.key === cacheKey && digestCache.expiresAt > now) {
    console.log("[aiService] 🗂️ Dashboard digest served from cache");
    return digestCache.text;
  }

  const prompt = `Generate a concise executive digest for Addis MESOB system dashboard.

Stats:
- Total users: ${stats.totalUsers || 0}
- Active teams: ${stats.activeTeams || 0}
- Services logged: ${stats.totalServicesLogged || 0}
- Evaluations completed: ${stats.evaluationsCompleted || 0}
- Top department: ${stats.topDepartment || "N/A"}
- Period: ${stats.period || "this week"}

Write 2-3 sentences (under 80 words) as a digest paragraph.
Sound like a city government performance update. Plain text only.`;

  const text = await generateText(prompt);

  digestCache.key = cacheKey;
  digestCache.text = text;
  digestCache.expiresAt = now + DIGEST_CACHE_TTL_MS;

  return text;
};

// ============================================================
// 4. MEETING MINUTES
// ============================================================
const generateMeetingMinutes = async (meetingData) => {
  const { title, date, attendees, agenda, notes } = meetingData;

  const prompt = `Format these raw meeting notes into official meeting minutes:

Meeting: ${title}
Date: ${date}
Attendees: ${attendees?.join(", ") || "Not specified"}
Agenda: ${agenda || "Not provided"}
Raw notes: ${notes}

Format as:
MEETING MINUTES
Date: [date]
Attendees: [list]
---
AGENDA ITEMS & DECISIONS:
[bullet points]
---
ACTION ITEMS:
[tasks/deadlines]
---
NEXT MEETING: [if mentioned]

Professional tone. Under 300 words.`;

  return generateText(prompt);
};

// ============================================================
// CHATBOT TOOLS — function declarations for Gemini tool calling
// ============================================================
const CHATBOT_TOOLS = [
  {
    name: "getDailyReports",
    description:
      "Get the current user's recent daily service reports with totals and departments.",
    parameters: {
      type: "OBJECT",
      properties: {
        days: { type: "NUMBER", description: "How many days back (default 7)" },
      },
      required: [],
    },
  },
  {
    name: "searchDocuments",
    description:
      "Search the CRRSA Document Vault by keyword. Returns titles, reference numbers and summaries.",
    parameters: {
      type: "OBJECT",
      properties: { query: { type: "STRING" } },
      required: ["query"],
    },
  },
  {
    name: "findServices",
    description:
      "Find CRRSA citizen services matching a description of the citizen's need.",
    parameters: {
      type: "OBJECT",
      properties: { query: { type: "STRING" } },
      required: ["query"],
    },
  },
];

const runChatToolCall = async (name, args, user) => {
  try {
    const DailyReport = require("../models/DailyReport");

    if (!user?._id) {
      return JSON.stringify({
        error: "Authenticated user information is missing.",
      });
    }

    // ============================================
    // TOOL 1: GET DAILY REPORTS
    // ============================================
    if (name === "getDailyReports") {
      const rawDays = Number(args?.days);

      const days = Number.isFinite(rawDays)
        ? Math.min(Math.max(Math.floor(rawDays), 1), 90)
        : 7;

      const since = new Date();
      since.setDate(since.getDate() - days);

      const reports = await DailyReport.find({
        createdBy: user._id,
        date: { $gte: since },
      })
        .sort({ date: -1 })
        .limit(10)
        .populate("team", "name")
        .select(
          "date grandTotal entries.dept entries.service entries.total entries.male entries.female summary status team",
        );

      return JSON.stringify(reports);
    }

    // ============================================
    // TOOL 2: SEARCH DOCUMENTS
    // ============================================
    if (name === "searchDocuments") {
      const CRRSADocument = require("../models/CRRSADocument");

      const query = String(args?.query || "").trim();

      if (!query || query.length > 100) {
        return JSON.stringify({
          error: "Please provide a valid search query.",
        });
      }

      // Apply the same document visibility rules
      // used by documentController.js.
      const filter = {
        isDeleted: false,
      };

      if (user.role === "employee") {
        filter.$or = [{ accessLevel: "employee" }, { uploadedBy: user._id }];
      } else if (user.role === "leader") {
        filter.$or = [
          {
            accessLevel: {
              $in: ["employee", "leader"],
            },
          },
          { uploadedBy: user._id },
        ];
      } else if (!["admin", "superadmin"].includes(user.role)) {
        return JSON.stringify({
          error: "You are not authorized to search documents.",
        });
      }

      // Admin and superadmin can search all documents.
      // Use the same MongoDB text index as documentController.js.
      filter.$text = {
        $search: query,
      };

      const documents = await CRRSADocument.find(filter)
        .select(
          "title referenceNumber documentType aiExtractedData.summary accessLevel",
        )
        .sort({ createdAt: -1 })
        .limit(5)
        .lean();

      return JSON.stringify({
        count: documents.length,
        documents,
      });
    }

    // ============================================
    // TOOL 3: FIND AVAILABLE SERVICES
    // ============================================
    if (name === "findServices") {
      const Service = require("../models/Service");

      const query = String(args?.query || "").trim();

      if (!query || query.length > 100) {
        return JSON.stringify({
          error: "Please provide a valid service search query.",
        });
      }

      // Escape special regex characters to prevent unintended regex patterns.
      const safeQuery = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const searchRegex = new RegExp(safeQuery, "i");

      // Search active services using both English and local-language fields.
      const services = await Service.find({
        active: true,
        $or: [
          { name: searchRegex },
          { nameEn: searchRegex },
          { dept: searchRegex },
          { deptEn: searchRegex },
        ],
      })
        .select("name nameEn dept deptEn stdTime")
        .sort({ deptEn: 1, nameEn: 1 })
        .limit(10)
        .lean();

      return JSON.stringify({
        count: services.length,
        services,
      });
    }

    return JSON.stringify({
      error: "Unknown chatbot tool.",
    });
  } catch (err) {
    console.error("[aiService] Chat tool execution failed:", {
      tool: name,
      code: err.code || "AI_TOOL_ERROR",
    });

    return JSON.stringify({
      error: "Unable to retrieve the requested information.",
    });
  }
};

const handleChatMessage = async (
  conversationHistory,
  userMessage,
  userContext,
  dataContext = "",
  uiLanguage = "am",
) => {
  if (
    !geminiInitialized &&
    !groqInitialized &&
    !cohereInitialized &&
    !deepseekInitialized
  ) {
    return {
      reply:
        "I'm currently unable to connect to any AI service. Please try again later or contact your system administrator.",
      followUps: [],
      data: null,
    };
  }

  const langRule =
    uiLanguage === "am"
      ? "Reply in formal, professional Amharic (Ethiopic script)."
      : uiLanguage === "om"
        ? "Reply in Afaan Oromoo."
        : "Reply in English.";
  const detected = /[\u1200-\u137F]/.test(userMessage) ? "am" : uiLanguage;

  const chatSystemPrompt = `${SYSTEM_CONTEXT}

You are the user-facing assistant chatbot. Current user:
Name: ${userContext.name}
Role: ${userContext.role}
Team: ${userContext.team || "No team assigned"}

=== LIVE SYSTEM DATA (authoritative — never contradict it, never invent numbers beyond it) ===
${dataContext || "No live data available for this user."}
=== END LIVE DATA ===

${langRule} If the user writes in Amharic, always answer in Amharic regardless of the default.

After your answer, suggest exactly 3 short follow-up questions the user might ask next (max 6 words each, in the same language as your reply).

CRITICAL — OUTPUT FORMAT: Return ONLY valid JSON, no markdown fences:
{
  "reply": "your full answer, markdown allowed (headings, bullet lists, tables)",
  "followUps": ["question 1", "question 2", "question 3"]
}

Keep the reply under 220 words unless the user asks for detail.
If asked "who developed this system", say: "This system was developed by Gezahegn Bekele and Bayisa Bekele from the Addis Ketema Branch Addis MESOB IT Department."
If you genuinely don't know something from the live data, say so and guide the user to the right page.`;

  const parseStructured = (text) => {
    try {
      const match = text.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        if (parsed.reply) {
          return {
            reply: parsed.reply,
            followUps: Array.isArray(parsed.followUps)
              ? parsed.followUps.slice(0, 3)
              : [],
            data: parsed.data || null,
          };
        }
      }
    } catch {
      /* fall through */
    }
    return { reply: text, followUps: [], data: null };
  };

  try {
    const history = (conversationHistory || []).slice(-10).map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.content,
    }));

    // ── Gemini path with tool calling (only when Gemini is available) ──
    for (const geminiModel of geminiInitialized && geminiClient
      ? [GEMINI_MODEL, GEMINI_FALLBACK_MODEL]
      : []) {
      try {
        const tools = [{ functionDeclarations: CHATBOT_TOOLS }];
        const chat = geminiClient.chats.create({
          model: geminiModel,
          config: {
            systemInstruction: chatSystemPrompt,
            tools,
            maxOutputTokens: 4096,
          },
          history: history.map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: m.content }],
          })),
        });

        let response = await withTimeout(
          chat.sendMessage({ message: userMessage }),
          20000,
          "Gemini tool chat",
        );
        let fnCalls = response.functionCalls || [];

        let guard = 0;
        while (fnCalls.length > 0 && guard < 3) {
          guard++;
          const parts =
            geminiModel === GEMINI_MODEL ? [{ text: "Tool results:" }] : [];
          for (const call of fnCalls) {
            const result = await runChatToolCall(call.name, call.args, {
              _id: userContext._id,
              name: userContext.name,
              role: userContext.role,
              team: userContext.team,
            });
            parts.push({
              functionResponse: {
                ...(call.id ? { id: call.id } : {}),
                name: call.name,
                response: { result: String(result).slice(0, 4000) },
              },
            });
          }
          // response = await chat.sendMessage({ message: parts });
          response = await withTimeout(
            chat.sendMessage({ message: parts }),
            20000,
            "Gemini tool chat",
          );
          fnCalls = response.functionCalls || [];
        }

        const text = response.text || "";
        if (text.trim()) return parseStructured(text);
        // fall through to the general chain if Gemini returned nothing usable
      } catch (err) {
        console.warn(
          "[aiService] Gemini tool-chat failed, falling back:",
          err.code || err.message,
        );
      }
    }

    // ── General provider chain (Groq / Cohere / DeepSeek) ──
    const text = await generateText(userMessage, chatSystemPrompt, history);
    return parseStructured(text);
  } catch (err) {
    console.error("[aiService] chatbot failed:", err.code || err.message);
    const reply =
      err.code === "AI_RATE_LIMIT"
        ? "The AI service is currently busy. Please try again in a few minutes."
        : err.code === "AI_AUTH_ERROR"
          ? "I'm unable to process requests right now due to a configuration issue. Please contact your system administrator."
          : err.code === "ALL_PROVIDERS_FAILED"
            ? "All AI services are currently unavailable. Please try again later."
            : "I'm having trouble processing your request. Please try again.";
    return { reply, followUps: [], data: null };
  }
};

// ============================================================
// 6. DOCUMENT OCR SUMMARY
// ============================================================
const summarizeDocumentContent = async (documentText, documentType) => {
  if (
    !geminiInitialized &&
    !groqInitialized &&
    !cohereInitialized &&
    !deepseekInitialized
  ) {
    return {
      summary: "Document uploaded. No AI service available.",
      extractedAt: new Date(),
    };
  }

  const prompt = `Review this scanned government document of type: "${documentType}".
Extracted text: ${documentText.substring(0, 2000)}

Return ONLY valid JSON (no markdown):
{
  "referenceNumber": "...",
  "citizenName": "...",
  "documentDate": "...",
  "summary": "one sentence"
}
Use null for missing fields.`;

  try {
    const text = await generateText(prompt);
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    return jsonMatch
      ? { ...JSON.parse(jsonMatch[0]), extractedAt: new Date() }
      : { summary: text, extractedAt: new Date() };
  } catch {
    return {
      summary: "Document uploaded. AI analysis unavailable.",
      extractedAt: new Date(),
    };
  }
};

// ============================================================
// 7. DOCUMENT VISION ANALYSIS
// ============================================================
const GEMINI_VISION_TIMEOUT_MS = 30000;

const analyzeDocumentImage = async (base64File, mimeType) => {
  if (!geminiInitialized && !groqInitialized) {
    console.error(
      "[aiService] ❌ No vision-capable provider initialized (Gemini and Groq both unavailable)",
    );
    return {
      confidence: "low",
      notes:
        "AI vision service is not available. Please fill in the fields manually.",
      documentType: "other",
    };
  }

  try {
    const base64Data = base64File.includes(",")
      ? base64File.split(",")[1]
      : base64File;

    if (!base64Data || base64Data.length < 100) {
      console.error("[aiService] ❌ Invalid or empty image data");
      return {
        confidence: "low",
        notes:
          "The image appears to be empty or invalid. Please try again with a different file.",
        documentType: "other",
      };
    }

    const fileSizeKB = Math.round((base64Data.length * 0.75) / 1024);
    console.log(
      `[aiService] 📄 Analyzing document (${fileSizeKB}KB, ${mimeType})`,
    );

    const prompt = `Analyze this document image for Ethiopian CRRSA government document detection.

IMPORTANT: This is an ETHIOPIAN government document.
Look for these Ethiopian government markers:
- "በኢትዮጵያ ፌዴራላዊ ዲሞክራሲያዊ ሪፐብሊክ" (Federal Democratic Republic of Ethiopia)
- "የልደት ምስክር ወረቀት" (Birth Certificate)

For Birth Certificates, look for:
- Child's name (የህፃኑ ስም / Child's Name)
- Father's name (የአባት ስም / Father's Name)  
- Mother's name (የእናት ስም / Mother's Name)
- Date of Birth (የትውልድ ቀን)
- Registration number (AABI No / ተ.ቁ)

Return ONLY this JSON (no other text):
{
  "documentType": "birth_certificate|death_certificate|marriage_certificate|divorce_certificate|residence_id|name_change|other",
  "title": "descriptive title",
  "citizenName": "person's name in English or null",
  "citizenNameAmharic": "name in Amharic or null",
  "issueDate": "YYYY-MM-DD or null",
  "issuingOfficer": "officer name or null",
  "issuingDepartment": "Civil Registry",
  "nationalId": "document number or null",
  "tags": ["ethiopian", "document"],
  "notes": "brief description",
  "confidence": "high|medium|low"
}`;

    const visionCallers = [
      {
        name: PROVIDERS.GEMINI,
        ready: geminiInitialized && geminiClient,
        fn: callGeminiVision,
      },
      {
        name: "gemini-fallback",
        ready: geminiInitialized && geminiClient,
        fn: (d, t, p) => callGeminiVision(d, t, p, GEMINI_FALLBACK_MODEL),
      },
      {
        name: PROVIDERS.GROQ,
        ready: groqInitialized && groqClient,
        fn: callGroqVision,
      },
      {
        name: "groq-fallback",
        ready: groqInitialized && groqClient,
        fn: (d, t, p) => callGroqVision(d, t, p, GROQ_VISION_FALLBACK_MODEL),
      },
    ];

    let text = null;
    let usedProvider = null;
    const visionErrors = [];

    for (const provider of visionCallers) {
      if (!provider.ready) continue;
      try {
        console.log(
          `[aiService] 🤖 Sending vision request to ${provider.name}...`,
        );
        const result = await provider.fn(base64Data, mimeType, prompt);
        text = result.text;
        usedProvider = result.provider;
        console.log(
          `[aiService] ✅ Vision response received from ${usedProvider}`,
        );
        break;
      } catch (err) {
        console.warn(
          `[aiService] ${provider.name} vision failed: ${err.code || "AI_ERROR"}`,
        );
        visionErrors.push({ provider: provider.name, error: err });
      }
    }

    if (text === null) {
      const lastErr = visionErrors[visionErrors.length - 1]?.error;
      const normalized = lastErr || new Error("All vision providers failed");
      normalized.code = normalized.code || "ALL_VISION_PROVIDERS_FAILED";
      normalized.provider = normalized.provider || "vision-chain";
      throw normalized;
    }

    let jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.warn(
        "[aiService] ⚠️ No JSON found in response:",
        text.substring(0, 200),
      );
      return {
        confidence: "low",
        notes:
          "AI could not parse the document. Please fill in the fields manually.",
        documentType: "other",
      };
    }

    let result;
    try {
      result = JSON.parse(jsonMatch[0]);
    } catch (parseError) {
      console.error("[aiService] ❌ JSON parse error:", parseError.message);
      return {
        confidence: "low",
        notes:
          "AI returned unparseable data. Please fill in the fields manually.",
        documentType: "other",
      };
    }

    result.documentType = result.documentType || "other";
    result.confidence = result.confidence || "low";
    result.notes = result.notes || "Document analyzed.";
    result.tags = result.tags || ["ethiopian", "document"];

    console.log(
      `[aiService] ✅ Analysis complete: ${result.documentType} (${result.confidence} confidence, via ${usedProvider})`,
    );
    return result;
  } catch (err) {
    const normalized =
      err.code && err.provider ? err : normalizeAIError(err, PROVIDERS.GEMINI);
    console.error(
      `[aiService] ❌ Vision analysis error [${normalized.code}]:`,
      normalized.message,
    );

    let notes = "AI analysis failed. Please fill in the fields manually.";
    if (normalized.code === "AI_TIMEOUT") {
      notes =
        "AI analysis is taking too long. Please fill in the fields manually.";
    } else if (normalized.code === "AI_RATE_LIMIT") {
      notes =
        "AI service is currently busy. Please fill in the fields manually and try again later.";
    } else if (normalized.code === "ALL_VISION_PROVIDERS_FAILED") {
      notes =
        "AI vision services are currently unavailable. Please fill in the fields manually.";
    }

    return {
      confidence: "low",
      notes: notes,
      documentType: "other",
    };
  }
};

// ============================================================
// 8. SMART SERVICE RECOMMENDATIONS
// ============================================================
const generateServiceRecommendations = async (query, availableServices) => {
  const serviceList = availableServices
    .slice(0, 50)
    .map((s) => `- ${s.nameEn || s.name} (${s.deptEn || s.dept})`)
    .join("\n");

  const prompt = `A citizen is asking: "${query}"

Available CRRSA services:
${serviceList || "- No services currently in database"}

Recommend the most relevant 3-5 services for this citizen.
Return ONLY valid JSON (no markdown):
{
  "recommendations": [
    {
      "serviceName": "exact service name from the list",
      "department": "department name",
      "reason": "one sentence why this service is relevant",
      "priority": "high|medium|low"
    }
  ],
  "summary": "one sentence guidance for the citizen"
}`;

  return generateText(prompt);
};

// ============================================================
// 9. PERFORMANCE TREND ANALYSIS
// ============================================================
const generatePerformanceTrend = async (reportsArray, teamName) => {
  const reportSummary = reportsArray
    .slice(0, 30)
    .map(
      (r) =>
        `${r.date}: ${r.grandTotal} services, top dept: ${[...(r.entries || [])].sort((a, b) => b.total - a.total)[0]?.dept || "N/A"}`,
    )
    .join("\n");

  const prompt = `Analyze performance trends for ${teamName || "this team"} over ${reportsArray.length} reports:

${reportSummary}

Provide:
1. Overall trend (improving/declining/stable) with specific evidence
2. Best and worst performing days/periods
3. Department or service that consistently leads
4. Any concerning patterns (e.g., consistent drops on certain days)
5. Three specific recommendations to improve performance

Under 250 words. Plain text, no markdown.`;

  return generateText(prompt);
};

// ============================================================
// 16. GOLDEN MONDAY — GALLERY DOCUMENT CATEGORIZATION (text-based)
// ============================================================
const categorizeGalleryDocumentText = async (
  extractedText,
  existingCategoryNames = [],
) => {
  const categoryList =
    existingCategoryNames.length > 0
      ? existingCategoryNames.join(", ")
      : "flag-raising, presentation, group-photo, attendees, event, other";

  const prompt = `This text was extracted from a document uploaded to the Golden Monday
staff event gallery at Addis MESOB.

Existing categories: ${categoryList}

Document text (may be truncated):
"""
${extractedText.slice(0, 3000)}
"""

Decide which existing category best fits. If none fit reasonably well,
propose one new short category name (2-4 words) instead.

Return ONLY valid JSON (no markdown fences):
{
  "category": "best existing category, or your proposed new name if none fit",
  "isNewCategory": true or false,
  "confidence": 0.0 to 1.0,
  "summary": "one sentence describing the document"
}`;

  try {
    const text = await generateText(prompt);
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return {
        category: "other",
        isNewCategory: false,
        confidence: 0.3,
        summary: "",
      };
    }
    return JSON.parse(jsonMatch[0]);
  } catch (err) {
    console.error(
      "[aiService] Gallery document categorization failed:",
      err.message,
    );
    return {
      category: "other",
      isNewCategory: false,
      confidence: 0,
      summary: "AI categorization unavailable.",
    };
  }
};

// ============================================================
// 10. CITIZEN COMPLAINT CATEGORIZER
// ============================================================
const categorizeComplaint = async (complaintText) => {
  const prompt = `A citizen submitted this complaint/feedback to Addis Ketema sub-city CRRSA office:

"${complaintText}"

Analyze and return ONLY valid JSON (no markdown):
{
  "category": "service_delay|staff_conduct|document_error|facility_issue|process_unclear|other",
  "severity": "high|medium|low",
  "department": "most likely responsible department or null",
  "suggestedResponse": "professional response draft in 2-3 sentences",
  "actionRequired": "specific action the office should take",
  "estimatedResolutionDays": 3
}`;

  const text = await generateText(prompt);
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  return jsonMatch
    ? JSON.parse(jsonMatch[0])
    : { category: "other", severity: "medium", suggestedResponse: text };
};

// ============================================================
// 11. AMHARIC / ENGLISH TRANSLATION
// ============================================================
const translateContent = async (text, targetLanguage) => {
  const langNames = {
    am: "Amharic (አማርኛ)",
    en: "English",
    om: "Afaan Oromoo (Oromo)",
  };
  const target = langNames[targetLanguage] || "English";

  const prompt = `Translate the following text to ${target}.
This is government/administrative content for Addis Ketema sub-city CRRSA services.
Maintain formal, professional tone appropriate for government documents.

Text to translate: "${text}"

Return ONLY the translated text, nothing else.`;

  return generateText(prompt);
};

// Alias so downstream helpers looking for `translateText` find it.
const translateText = translateContent;

// ============================================================
// 12. SMART REPORT TITLE GENERATOR
// ============================================================
const generateReportTitle = async (reportContext) => {
  const { type, period, teamName, highlights } = reportContext;

  const prompt = `Generate a professional government report title for:
Report Type: ${type}
Period: ${period}
Team: ${teamName || "Addis Ketema CRRSA"}
Key highlights: ${highlights || "standard performance report"}

Generate 3 title options in this JSON format (no markdown):
{
  "titles": [
    {"en": "English title", "am": "Amharic title"},
    {"en": "English title 2", "am": "Amharic title 2"},
    {"en": "English title 3", "am": "Amharic title 3"}
  ],
  "recommended": 0
}`;

  const text = await generateText(prompt);
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  return jsonMatch
    ? JSON.parse(jsonMatch[0])
    : {
        titles: [
          { en: `${type} Report — ${period}`, am: `${type} ሪፖርት — ${period}` },
        ],
        recommended: 0,
      };
};

// ============================================================
// 13. GOLDEN MONDAY — SESSION RECAP
// ============================================================
const generateGoldenMondayRecap = async ({
  title,
  date,
  organization,
  speaker,
  rawNotes,
}) => {
  const prompt = `You are writing the official recap for a "Golden Monday" staff
capacity-building session at ${organization || "Addis MESOB"}.

Session: ${title}
Date: ${date || new Date().toISOString().slice(0, 10)}
Speaker/Presenter: ${speaker || "Staff Member"}

Raw notes taken during the session:
"""
${rawNotes}
"""

Return ONLY valid JSON (no markdown fences):
{
  "recapEn": "3-5 sentence professional English recap of what was covered and why it matters",
  "recapAm": "same recap translated into natural, formal Amharic (አማርኛ)",
  "keyTakeaway": "one single-sentence key takeaway staff should remember",
  "suggestedTags": ["3-5 short topic tags"]
}`;

  const text = await generateText(prompt);
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    return {
      recapEn: text.slice(0, 600),
      recapAm: "",
      keyTakeaway: "",
      suggestedTags: [],
    };
  }
  return JSON.parse(jsonMatch[0]);
};

// ============================================================
// 14. GOLDEN MONDAY — TOPIC SUGGESTIONS
// ============================================================
const generateGoldenMondayTopics = async (recentSessions = []) => {
  const history =
    recentSessions
      .map((s) => `- ${s.title} (${new Date(s.date).toDateString()})`)
      .join("\n") || "No prior sessions recorded yet.";

  const prompt = `Golden Monday is a weekly staff capacity-building session for
Addis MESOB (Addis Ababa City Administration). Recent session history:
${history}

Suggest 6 NEW topics for upcoming sessions that have NOT already been covered,
spanning a mix of: good governance, anti-corruption, service delivery
improvement, QMS standards, exemplary work showcases, problem-solving, team
collaboration, and digital/technology literacy.

Return ONLY valid JSON (no markdown fences):
{
  "topics": [
    {"title": "Topic title", "reason": "one sentence on why it's timely", "category": "one of the themes above"}
  ]
}`;

  const text = await generateText(prompt);
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return [];
  const parsed = JSON.parse(jsonMatch[0]);
  return parsed.topics || [];
};

// ============================================================
// 15. GOLDEN MONDAY — PRESENTATION TOPIC IDEAS
// ============================================================
const generatePresentationTopicIdeas = async ({
  presenterName,
  department,
  recentTitles = [],
}) => {
  const history =
    recentTitles.length > 0
      ? recentTitles.map((t) => `- ${t}`).join("\n")
      : "No prior presentation titles recorded yet.";

  const prompt = `${presenterName} from the ${department || "their"} department
at Addis MESOB has just been assigned to present at the next Golden Monday
session (a 50-minute peer-led staff training slot).

Titles already presented recently (avoid close repeats):
${history}

Suggest 5 short, concrete presentation title ideas they could choose from —
relevant to a city-administration office worker, covering a mix of their
likely department expertise and general professional development
(communication, service delivery, digital tools, problem-solving,
governance). Titles only, no descriptions.

Return ONLY valid JSON (no markdown fences):
{ "titles": ["Title 1", "Title 2", "Title 3", "Title 4", "Title 5"] }`;

  const text = await generateText(prompt);
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return [];
  const parsed = JSON.parse(jsonMatch[0]);
  return parsed.titles || [];
};

module.exports = {
  generateText,
  generateDailyInsight,
  generateEvaluationSummary,
  generateDashboardDigest,
  generateMeetingMinutes,
  handleChatMessage,
  summarizeDocumentContent,
  analyzeDocumentImage,
  generateServiceRecommendations,
  generatePerformanceTrend,
  categorizeComplaint,
  translateContent,
  // Aliases so services/telegram/trilingual.js (and anything else
  // that expects one of these names) can call into the translator.
  translate: translateContent,
  translateText: translateContent,
  generateReportTitle,
  generateGoldenMondayRecap,
  generateGoldenMondayTopics,
  generatePresentationTopicIdeas,
  categorizeGalleryDocumentText,
};
