// Vercel Serverless Function: /api/auth/config
// Exposes ONLY public Supabase client settings (URL + Anon Key) from Vercel Environment Variables.
// Never exposes SUPABASE_SERVICE_ROLE_KEY or BANGUNWEB_API_KEY.

module.exports = function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const supabaseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || "").trim();
  const authEnabled = Boolean(supabaseUrl && supabaseAnonKey);

  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({
    authEnabled,
    supabaseUrl: authEnabled ? supabaseUrl : "",
    supabaseAnonKey: authEnabled ? supabaseAnonKey : "",
  });
};
