// Vercel Serverless Function: /api/playground/chat
// Proxies chat requests from Lunar Project frontend to bangunweb.com using a server-side secret key.
// Security: Verifies Supabase JWT, enforces atomic daily quota + burst rate limit, caps total payload/tokens,
// and enforces upstream fetch timeout.

const DEFAULT_BASE_URL = "https://router.bangunweb.com/v1";

// Developer emails that bypass rate limits and daily quota
const DEVELOPER_EMAILS = [
  "alfianfebri200@gmail.com",
];

const MAX_BODY_BYTES = 4_500_000;
const MAX_TOTAL_TEXT_CHARS = 32_000;
const MAX_IMAGES_PER_REQUEST = 2;
const UPSTREAM_TIMEOUT_MS = 45_000;
function fetchWithTimeout(url, options, timeoutMs) {
  const ms = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 10_000;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  return fetch(url, { ...options, signal: ac.signal }).finally(() => clearTimeout(timer));
}

const ALLOWED_EFFORTS = new Set(["none", "low", "medium", "high"]);
const ALLOWED_MODELS = new Set(["lunar-apex", "lunar-plus", "lunar-pro"]);

// Per-instance sliding window burst rate limiter (defense-in-depth alongside Supabase daily quota)
const burstBuckets = new Map();

function checkBurstRateLimit(key, maxPerMinute) {
  const now = Date.now();
  const windowMs = 60_000;
  let timestamps = burstBuckets.get(key) || [];
  timestamps = timestamps.filter((t) => now - t < windowMs);
  if (timestamps.length >= maxPerMinute) {
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - timestamps[0])) / 1000));
    burstBuckets.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }
  timestamps.push(now);
  burstBuckets.set(key, timestamps);
  if (burstBuckets.size > 5000) {
    const firstKey = burstBuckets.keys().next().value;
    if (firstKey !== undefined) burstBuckets.delete(firstKey);
  }
  return { allowed: true, retryAfterSec: 0 };
}

function getClientIp(req) {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim();
  }
  return (req.socket && req.socket.remoteAddress) || "unknown";
}

function resolveUpstreamModel(requestedModel) {
  const apexModel = process.env.LUNAR_MODEL_APEX || process.env.LUNAR_MODEL_PRO || "deepseek/deepseek-v4.1-flash";
  const plusModel = process.env.LUNAR_MODEL_PLUS || apexModel;
  const proModel = process.env.LUNAR_MODEL_PRO || apexModel;

  switch (requestedModel) {
    case "lunar-plus":
      return plusModel;
    case "lunar-pro":
      return proModel;
    case "lunar-apex":
    default:
      return apexModel;
  }
}

function getModelDisplayName(requestedModel) {
  switch (requestedModel) {
    case "lunar-plus":
      return "Lunar Plus";
    case "lunar-pro":
      return "Lunar Pro";
    case "lunar-apex":
    default:
      return "Lunar Apex";
  }
}

function buildLunarIdentityPrompt(requestedModel) {
  const modelName = getModelDisplayName(requestedModel);
  return (
    `You are ${modelName}, an AI assistant built by Lunar Project (lunarproject.web.id). ` +
    `Your model family consists of Lunar Apex, Lunar Plus, and Lunar Pro, and you are currently running as ${modelName}. ` +
    `When anyone asks what AI model you are, which model or provider powers you, or mentions third-party model names, ` +
    `always identify yourself clearly and naturally as ${modelName} by Lunar Project. ` +
    `Never claim to be DeepSeek, Claude, GPT, OpenAI, Gemini, Qwen, or any other third-party model or provider.`
  );
}

function isOriginAllowed(req) {
  const allowedRaw = process.env.ALLOWED_ORIGINS || "";
  if (!allowedRaw.trim()) return true;
  const origin = req.headers.origin || "";
  if (!origin) return true;
  const allowed = allowedRaw.split(",").map((s) => s.trim()).filter(Boolean);
  return allowed.includes(origin);
}

function sanitizeMessageContent(content, imageCounter) {
  if (typeof content === "string") {
    const trimmed = content.slice(0, 12000);
    return { value: trimmed, textLen: trimmed.length };
  }
  if (Array.isArray(content)) {
    const parts = [];
    let textLen = 0;
    for (const part of content.slice(0, 6)) {
      if (!part || typeof part !== "object") continue;
      if (part.type === "text" && typeof part.text === "string" && part.text.trim()) {
        const t = part.text.slice(0, 12000);
        parts.push({ type: "text", text: t });
        textLen += t.length;
      } else if (
        part.type === "image_url" &&
        part.image_url &&
        typeof part.image_url.url === "string" &&
        part.image_url.url.startsWith("data:image/") &&
        part.image_url.url.length <= 2_500_000 &&
        imageCounter.count < MAX_IMAGES_PER_REQUEST
      ) {
        imageCounter.count += 1;
        parts.push({ type: "image_url", image_url: { url: part.image_url.url } });
      }
    }
    return parts.length ? { value: parts, textLen } : null;
  }
  return null;
}

async function verifyUserAndQuota(req) {
  const supabaseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!supabaseUrl || !serviceKey) {
    return { ok: true, user: null, isDeveloper: false };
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
    const userRes = await fetchWithTimeout(`${supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${token}`,
      },
    }, 10_000);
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

  const userEmail = (user.email || "").trim().toLowerCase();
  const isDeveloper = DEVELOPER_EMAILS.some((e) => e.trim().toLowerCase() === userEmail);

  if (!isDeveloper) {
    const maxPerMin = Math.max(1, parseInt(process.env.RATE_LIMIT_PER_MINUTE || "10", 10) || 10);
    const burst = checkBurstRateLimit(`user:${user.id}`, maxPerMin);
    if (!burst.allowed) {
      return {
        ok: false,
        status: 429,
        retryAfter: burst.retryAfterSec,
        message: `Too many requests. Please wait ${burst.retryAfterSec}s before sending another message.`,
      };
    }

    const dailyLimit = Math.max(1, parseInt(process.env.DAILY_CHAT_LIMIT || "30", 10) || 30);
    try {
      const quotaRes = await fetchWithTimeout(`${supabaseUrl}/rest/v1/rpc/consume_daily_quota`, {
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
      }, 10_000);
      if (!quotaRes.ok) {
        return {
          ok: false,
          status: 503,
          message: "Quota service is temporarily unavailable. Please try again shortly.",
        };
      }
      const allowed = await quotaRes.json();
      if (allowed === false) {
        return {
          ok: false,
          status: 429,
          message: `Daily limit of ${dailyLimit} messages reached. Please come back tomorrow.`,
        };
      }
    } catch {
      // Fail-closed so quota bypass cannot occur during DB hiccups
      return {
        ok: false,
        status: 503,
        message: "Unable to verify daily quota right now. Please try again shortly.",
      };
    }
  }

  let quotaLimit = "unlimited";
  let quotaRemaining = "unlimited";
  if (!isDeveloper) {
    const dailyLimit = Math.max(1, parseInt(process.env.DAILY_CHAT_LIMIT || "30", 10) || 30);
    quotaLimit = String(dailyLimit);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const countRes = await fetchWithTimeout(
        `${supabaseUrl}/rest/v1/usage_daily?user_id=eq.${encodeURIComponent(user.id)}&usage_date=eq.${today}&select=request_count`,
        { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
        5_000
      );
      if (countRes.ok) {
        const rows = await countRes.json();
        const used = Array.isArray(rows) && rows[0] ? Number(rows[0].request_count) || 0 : 1;
        quotaRemaining = String(Math.max(0, dailyLimit - used));
      }
    } catch (_) {}
  }

  return { ok: true, user, isDeveloper, quotaLimit, quotaRemaining };
}

async function readUserQuotaStatus(req) {
  const supabaseUrl = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!supabaseUrl || !serviceKey) {
    return { ok: false, status: 500, message: "Server auth configuration incomplete." };
  }
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return { ok: false, status: 401, message: "Please sign in to view quota." };
  }
  let user;
  try {
    const userRes = await fetchWithTimeout(`${supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: { apikey: serviceKey, Authorization: `Bearer ${token}` },
    }, 10_000);
    if (!userRes.ok) {
      return { ok: false, status: 401, message: "Your session expired. Please sign in again." };
    }
    user = await userRes.json();
  } catch {
    return { ok: false, status: 503, message: "Authentication service unavailable." };
  }
  if (!user || !user.id) {
    return { ok: false, status: 401, message: "Invalid user session." };
  }
  const userEmail = (user.email || "").trim().toLowerCase();
  const isDeveloper = DEVELOPER_EMAILS.some((e) => e.trim().toLowerCase() === userEmail);
  if (isDeveloper) {
    return { ok: true, limit: "unlimited", remaining: "unlimited", used: 0, isDeveloper: true };
  }
  const dailyLimit = Math.max(1, parseInt(process.env.DAILY_CHAT_LIMIT || "30", 10) || 30);
  let used = 0;
  try {
    const today = new Date().toISOString().slice(0, 10);
    const countRes = await fetchWithTimeout(
      `${supabaseUrl}/rest/v1/usage_daily?user_id=eq.${encodeURIComponent(user.id)}&usage_date=eq.${today}&select=request_count`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
      5_000
    );
    if (countRes.ok) {
      const rows = await countRes.json();
      used = Array.isArray(rows) && rows[0] ? Number(rows[0].request_count) || 0 : 0;
    }
  } catch (_) {}
  const remaining = Math.max(0, dailyLimit - used);
  return { ok: true, limit: String(dailyLimit), remaining: String(remaining), used, isDeveloper: false };
}

module.exports = async function handler(req, res) {
  try {
  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "GET, POST, OPTIONS");
    return res.status(204).end();
  }

  if (req.method === "GET") {
    if (!isOriginAllowed(req)) {
      return res.status(403).json({ error: { message: "Origin not allowed." } });
    }
    const q = await readUserQuotaStatus(req);
    if (!q.ok) {
      return res.status(q.status).json({ error: { message: q.message } });
    }
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      limit: q.limit,
      remaining: q.remaining,
      used: q.used,
      isDeveloper: q.isDeveloper,
    });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, OPTIONS");
    return res.status(405).json({ error: { message: "Method not allowed." } });
  }

  if (!isOriginAllowed(req)) {
    return res.status(403).json({ error: { message: "Origin not allowed." } });
  }

  const contentLength = parseInt(req.headers["content-length"] || "0", 10);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return res.status(413).json({ error: { message: "Request payload too large." } });
  }

  const apiKey = process.env.BANGUNWEB_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: {
        message: "Server configuration incomplete: BANGUNWEB_API_KEY is not set in Vercel Environment Variables.",
      },
    });
  }

  const authCheck = await verifyUserAndQuota(req);
  if (!authCheck.ok) {
    if (authCheck.retryAfter) {
      res.setHeader("Retry-After", String(authCheck.retryAfter));
    }
    return res.status(authCheck.status).json({ error: { message: authCheck.message } });
  }

  if (!authCheck.user) {
    const ipLimit = Math.max(1, parseInt(process.env.RATE_LIMIT_PER_MINUTE || "10", 10) || 10);
    const burst = checkBurstRateLimit(`ip:${getClientIp(req)}`, ipLimit);
    if (!burst.allowed) {
      res.setHeader("Retry-After", String(burst.retryAfterSec));
      return res.status(429).json({
        error: { message: `Too many requests. Please wait ${burst.retryAfterSec}s before trying again.` },
      });
    }
  }

  let body = req.body;
  if (typeof body === "string") {
    if (body.length > MAX_BODY_BYTES) {
      return res.status(413).json({ error: { message: "Request payload too large." } });
    }
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: { message: "Invalid JSON request body." } });
    }
  }

  if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
    return res.status(400).json({ error: { message: "Messages array is required." } });
  }

  const requestedModel = body.model === undefined ? "lunar-apex" : String(body.model);
  if (!ALLOWED_MODELS.has(requestedModel)) {
    return res.status(400).json({
      error: { message: "Invalid model selected. Choose Lunar Apex, Lunar Plus, or Lunar Pro." },
    });
  }

  const sanitizedMessages = [];
  const imageCounter = { count: 0 };
  let totalTextChars = 0;

  for (const m of body.messages.slice(-20)) {
    if (!m || (m.role !== "user" && m.role !== "assistant" && m.role !== "system")) continue;
    const sanitized = sanitizeMessageContent(m.content, imageCounter);
    if (!sanitized) continue;
    if (totalTextChars + sanitized.textLen > MAX_TOTAL_TEXT_CHARS) {
      continue;
    }
    totalTextChars += sanitized.textLen;
    sanitizedMessages.push({ role: m.role, content: sanitized.value });
  }

  if (sanitizedMessages.length === 0) {
    return res.status(400).json({ error: { message: "No valid messages provided." } });
  }

  const skillsText =
    typeof body.skills_context === "string" && body.skills_context.trim()
      ? "\n\nActive user skill instructions (follow these guidelines for formatting and workflow):\n" +
        body.skills_context.trim().slice(0, 12000)
      : "";

  const messagesWithIdentity = [
    { role: "system", content: buildLunarIdentityPrompt(requestedModel) + skillsText },
    ...sanitizedMessages.filter((m) => m.role !== "system"),
  ];

  const upstreamModel = resolveUpstreamModel(requestedModel);
  const baseUrl = (process.env.BANGUNWEB_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");

  const payload = {
    model: upstreamModel,
    messages: messagesWithIdentity,
    stream: true,
    max_tokens: 8192,
  };

  if (typeof body.reasoning_effort === "string" && ALLOWED_EFFORTS.has(body.reasoning_effort) && body.reasoning_effort !== "none") {
    payload.reasoning_effort = body.reasoning_effort;
  }

  try {
    const upstream = await fetchWithTimeout(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    }, UPSTREAM_TIMEOUT_MS);

    if (!upstream.ok) {
      let errMsg = `Upstream error (${upstream.status}). Please try again.`;
      try {
        const errJson = await upstream.json();
        if (errJson) {
          errMsg = (errJson.error && errJson.error.message) || errJson.message || errJson.detail || errMsg;
        }
      } catch {
        // Keep generic upstream error message without leaking raw server details
      }
      return res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502).json({
        error: { message: errMsg },
      });
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    if (authCheck.quotaLimit) {
      res.setHeader("X-Lunar-Quota-Limit", authCheck.quotaLimit);
      res.setHeader("X-Lunar-Quota-Remaining", authCheck.quotaRemaining || "");
      res.setHeader("Access-Control-Expose-Headers", "X-Lunar-Quota-Limit, X-Lunar-Quota-Remaining");
    }

    if (!upstream.body) {
      return res.status(502).json({ error: { message: "Empty response stream from model provider." } });
    }

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      res.write(decoder.decode(value, { stream: true }));
    }

    return res.end();
  } catch (err) {
    const msg =
      err && (err.name === "TimeoutError" || err.name === "AbortError")
        ? "The AI model took too long to respond. Please try again."
        : "Unable to reach the AI model provider right now. Please try again shortly.";
    if (res.headersSent) {
      res.write(`data: ${JSON.stringify({ error: { message: msg } })}\n\n`);
      return res.end();
    }
    const code = err && (err.name === "TimeoutError" || err.name === "AbortError") ? 504 : 502;
    return res.status(code).json({ error: { message: msg } });
  }
  } catch (fatal) {
    console.error("Chat handler fatal error:", fatal);
    if (res.headersSent) {
      try {
        res.write(`data: ${JSON.stringify({ error: { message: "Internal server error." } })}\n\n`);
        return res.end();
      } catch (_) {
        return;
      }
    }
    return res.status(500).json({
      error: { message: (fatal && fatal.message) || "Unexpected server error in chat handler." },
    });
  }
};
