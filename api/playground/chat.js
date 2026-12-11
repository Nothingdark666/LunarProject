// Vercel Serverless Function: /api/playground/chat
// Proxies chat requests from Lunar Project frontend to bangunweb.com using a server-side secret key.
// When SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set, verifies user JWT and enforces daily quota.

const DEFAULT_BASE_URL = "https://router.bangunweb.com/v1";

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

  // If Supabase is not configured yet, skip auth gate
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

  const upstreamModel = resolveUpstreamModel(body.model);
  const baseUrl = (process.env.BANGUNWEB_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");

  const payload = {
    model: upstreamModel,
    messages: sanitizedMessages,
    stream: true,
    max_tokens: 4096,
  };

  if (body.reasoning_effort && body.reasoning_effort !== "none") {
    payload.reasoning_effort = body.reasoning_effort;
  }

  try {
    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    });

    if (!upstream.ok) {
      let errMsg = `Upstream error (${upstream.status}). Please try again.`;
      try {
        const errJson = await upstream.json();
        if (errJson && errJson.error && errJson.error.message) {
          errMsg = errJson.error.message;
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
    return res.status(502).json({
      error: { message: "Unable to reach the AI model provider right now. Please try again shortly." },
    });
  }
};
