# Lunar Project

Free browser-based AI chat workspace at `https://lunarproject.web.id/` with no login required and a server-side Vercel proxy for upstream API credentials.

## Environment Variables (Vercel)

Add these in **Vercel Project > Settings > Environment Variables**:

- `BANGUNWEB_API_KEY`: Your secret API key from `https://bangunweb.com/`
- `BANGUNWEB_BASE_URL`: `https://router.bangunweb.com/v1`
- `LUNAR_MODEL_APEX`: Upstream model ID for **Lunar Apex**
- `LUNAR_MODEL_PLUS`: Upstream model ID for **Lunar Plus**
- `LUNAR_MODEL_PRO`: Upstream model ID for **Lunar Pro**
