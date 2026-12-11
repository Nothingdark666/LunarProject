// Vercel Serverless Function: /api/playground/chat
// Proxies chat requests from Lunar Project frontend with automatic multi-provider & multi-key failover.
// Tries free provider keys first, and falls back to BANGUNWEB_API_KEY only if all free providers fail.
// Keeps Supabase auth + daily quota verification intact (with developer email bypass).

const DEVELOPER_EMAILS = ["alfianfebri200@gmail.com"];

const PROVIDER_POOL = [
  {
    name: "FreeToken",
    endpoint: "https://freetoken.website/v1/chat/completions",
    keys: [
      "sk-tf-bmt44kxuocvyxqztl293chggwbtg1n35",
      "sk-tf-a4yzz9ronyenfp5wn2f8f232kznq9kkp",
      "sk-tf-udeohiwjjpt90j0tnafg26e5bh4um7im",
      "sk-tf-5rm2umlb4fwjrh1e7pu687mxns7nvr02",
      "sk-tf-x9u0xfizkqzayeenxbk1afws1kd4z07h",
    ],
    models: {
      "lunar-apex": "DeepSeek-V4-Pro",
      "lunar-plus": "claude-5-sonnet",
      "lunar-pro": "DeepSeek-V4-Flash",
    },
    supportsReasoning: true,
  },
  {
    name: "Groq",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    keys: ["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"],
    models: {
      "lunar-apex": "llama-3.3-70b-versatile",
      "lunar-plus": "llama-3.3-70b-versatile",
      "lunar-pro": "llama-3.1-8b-instant",
    },
    supportsReasoning: false,
  },
  {
    name: "CometAPI",
    endpoint: "https://api.cometapi.com/v1/chat/completions",
    keys: ["sk-Vgf0zDtBeRKTdplxQEa1mMfPEbTVHpyKwTtD5zx36eQJABlg"],
    models: {
      "lunar-apex": "deepseek-reasoner",
      "lunar-plus": "gpt-4o-mini",
      "lunar-pro": "gemini-2.0-flash",
    },
    supportsReasoning: false,
  },
  {
    name: "DahlGlobal",
    endpoint: "https://inference.dahl.global/v1/chat/completions",
    keys: [
      "dahl_JM5n8VpwDq7JLyvxqKTVhgEiXAMmDMJug",
      "dahl_y4n3gGXzsG883n1yydVMG4mT6ZwE3NF3",
    ],
    models: {
      "lunar-apex": "deepseek-ai/DeepSeek-V4-Flash-0731",
      "lunar-plus": "MiniMaxAI/MiniMax-M2.7",
      "lunar-pro": "Qwen/Qwen3.8-Flash-Next",
    },
    supportsReasoning: false,
  },
  {
    name: "GeminiOpenAI",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    keys: [
      "AQ.Ab8RN6KQVoXCS89sMt1vpJjt02YXjBSQCexU7bOkedNwguCanQ",
      "AQ.Ab8RN6IJxozrcK5GK3PR0hxtwKvGlvJehU3Y5nO6c8RpscjqFA",
      "AQ.Ab8RN6KOrRwJYR5uCbUZ-5C-MLRE9E738qmlWKFBA9H-mOSV6w",
    ],
    models: {
      "lunar-apex": "gemini-2.5-flash-lite",
      "lunar-plus": "gemini-2.5-flash-lite",
      "lunar-pro": "gemini-flash-latest",
    },
    supportsReasoning: false,
  },
  {
    name: "Pollinations",
    endpoint: "https://text.pollinations.ai/openai/chat/completions",
    keys: [""],
    models: {
      "lunar-apex": "openai",
      "lunar-plus": "openai",
      "lunar-pro": "openai",
    },
    supportsReasoning: false,
  },
];

function buildCandidateAttempts(requestedModel) {
  const attempts = [];
  const tier =
    requestedModel === "lunar-plus" || requestedModel === "lunar-pro"
      ? requestedModel
      : "lunar-apex";

  // 1. Try all free/community providers & keys first
  for (const provider of PROVIDER_POOL) {
    const model = provider.models[tier] || provider.models["lunar-apex"];
    for (const key of provider.keys) {
      attempts.push({
        name: provider.name,
        endpoint: provider.endpoint,
        key,
        model,
        supportsReasoning: Boolean(provider.supportsReasoning),
      });
    }
  }

  // 2. Last-resort fallback: use BANGUNWEB_API_KEY from Vercel Env only if all free providers fail
  const envKey = (process.env.BANGUNWEB_API_KEY || "").trim();
  if (envKey) {
    const envBase = (process.env.BANGUNWEB_BASE_URL || "https://router.bangunweb.com/v1").replace(/\/+$/, "");
    const apexModel = process.env.LUNAR_MODEL_APEX || process.env.LUNAR_MODEL_PRO || "deepseek/deepseek-v4.1-flash";
    const plusModel = process.env.LUNAR_MODEL_PLUS || apexModel;
    const proModel = process.env.LUNAR_MODEL_PRO || apexModel;
    const modelMap = {
      "lunar-apex": apexModel,
      "lunar-plus": plusModel,
      "lunar-pro": proModel,
    };
    attempts.push({
      name: "BangunWebEnv",
      endpoint: `${envBase}/chat/completions`,
      key: envKey,
      model: modelMap[tier],
      supportsReasoning: true,
    });
  }

  return attempts;
}

function isOriginAllowed(req) {
  const allowedRaw = process.env.ALLOWED_ORIGINS || "";
  if (!allowedRaw.trim()) return true;
  const origin = req.headers.origin || "";
  if (!origin) return true;
  const allowed = allowedRaw.split(",").map((s) => s.trim()).filter(Boolean);
  return allowed.includes(origin);
}

async function verifyUserAndQuota(req) {
  const supabaseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!supabaseUrl || !serviceKey) {
    return { ok: true, user: null };
  }

  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return {
      ok: false,
      status: 401,
      message: "Please sign in to chat with Lunar AI.",
    };
  }

  let user = null;
  try {
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!userRes.ok) {
      return {
        ok: false,
        status: 401,
        message: "Your session expired. Please sign in again.",
      };
    }
    user = await userRes.json();
  } catch {
    return {
      ok: false,
      status: 502,
      message: "Unable to verify session right now. Please try again.",
    };
  }

  if (!user || !user.id) {
    return {
      ok: false,
      status: 401,
      message: "Invalid user session. Please sign in again.",
    };
  }

  // Developer account has no daily message limit
  if (user.email && DEVELOPER_EMAILS.includes(user.email.toLowerCase())) {
    return { ok: true, user };
  }

  const dailyLimit = Math.max(1, parseInt(process.env.DAILY_CHAT_LIMIT || "50", 10) || 50);
  try {
    const quotaRes = await fetch(`${supabaseUrl}/rest/v1/rpc/consume_daily_quota`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
      body: JSON.stringify({
        p_user_id: user.id,
        p_limit: dailyLimit,
      }),
    });
    if (quotaRes.ok) {
      const allowed = await quotaRes.json();
      if (allowed === false) {
        return {
          ok: false,
          status: 429,
          message: `Daily limit of ${dailyLimit} messages reached. Please come back tomorrow.`,
        };
      }
    }
  } catch {
    // Allow chat if quota RPC is temporarily unavailable
  }

  return { ok: true, user };
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ error: { message: "Method not allowed." } });
  }

  if (!isOriginAllowed(req)) {
    return res.status(403).json({ error: { message: "Origin not allowed." } });
  }

  const authCheck = await verifyUserAndQuota(req);
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ error: { message: authCheck.message } });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: { message: "Invalid JSON request body." } });
    }
  }

  if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
    return res.status(400).json({ error: { message: "Messages array is required." } });
  }

  const sanitizedMessages = body.messages
    .filter((m) => m && (m.role === "user" || m.role === "assistant" || m.role === "system") && typeof m.content === "string")
    .slice(-20)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, 12000),
    }));

  if (sanitizedMessages.length === 0) {
    return res.status(400).json({ error: { message: "No valid messages provided." } });
  }

  const attempts = buildCandidateAttempts(body.model);
  let lastStatus = 502;
  let lastMessage = "All AI providers failed to respond. Please try again shortly.";

  for (const attempt of attempts) {
    const payload = {
      model: attempt.model,
      messages: sanitizedMessages,
      stream: true,
      max_tokens: 4096,
    };

    if (attempt.supportsReasoning && body.reasoning_effort && body.reasoning_effort !== "none") {
      payload.reasoning_effort = body.reasoning_effort;
    }

    const headers = { "Content-Type": "application/json" };
    if (attempt.key) {
      headers.Authorization = `Bearer ${attempt.key}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);

    try {
      const upstream = await fetch(attempt.endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!upstream.ok || !upstream.body) {
        lastStatus = upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502;
        try {
          const errJson = await upstream.json();
          if (errJson && errJson.error && errJson.error.message) {
            lastMessage = errJson.error.message;
          }
        } catch {
          // Try next key/provider
        }
        continue;
      }

      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        res.write(decoder.decode(value, { stream: true }));
      }

      return res.end();
    } catch {
      clearTimeout(timer);
      // Network error or timeout: automatically fall back to next key/provider
      continue;
    }
  }

  return res.status(lastStatus).json({
    error: { message: lastMessage },
  });
};
