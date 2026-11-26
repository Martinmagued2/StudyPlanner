/**
 * GitHub OAuth / GitHub App Authorization & Code Exchange Endpoint
 * Supports:
 * - GET /api/github/oauth?action=status -> Returns whether GITHUB_CLIENT_ID & GITHUB_CLIENT_SECRET are configured
 * - GET /api/github/oauth?action=authorize&redirect_uri=... -> Redirects user to GitHub OAuth authorize screen
 * - POST /api/github/oauth { code, redirect_uri } -> Exchanges temporary OAuth code for access_token safely server-side
 */
export default async function handler(req: any, res: any) {
  const clientId = (process.env.GITHUB_CLIENT_ID || process.env.VITE_GITHUB_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GITHUB_CLIENT_SECRET || process.env.VITE_GITHUB_CLIENT_SECRET || '').trim();

  if (req.method === 'GET') {
    const action = String(req.query?.action || 'status');

    if (action === 'status') {
      return res.status(200).json({
        ok: true,
        oauthConfigured: Boolean(clientId && clientSecret),
        clientIdConfigured: Boolean(clientId),
        clientSecretConfigured: Boolean(clientSecret)
      });
    }

    if (action === 'authorize') {
      if (!clientId) {
        return res.status(400).json({
          ok: false,
          error:
            'GITHUB_CLIENT_ID is not configured on the server. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Vercel / .env.local, or connect immediately using a GitHub Personal Access Token / GitHub App Token.'
        });
      }

      const redirectUri = String(req.query?.redirect_uri || '').trim();
      const state = String(req.query?.state || `nook_${Date.now()}`);
      const scope = String(req.query?.scope || 'repo read:org read:user notifications workflow');

      const params = new URLSearchParams({
        client_id: clientId,
        scope,
        state
      });
      if (redirectUri) {
        params.set('redirect_uri', redirectUri);
      }

      const authorizeUrl = `https://github.com/login/oauth/authorize?${params.toString()}`;
      res.statusCode = 302;
      res.setHeader('Location', authorizeUrl);
      return res.end();
    }

    return res.status(400).json({ ok: false, error: 'Unsupported GET action' });
  }

  if (req.method === 'POST') {
    if (!clientId || !clientSecret) {
      return res.status(400).json({
        ok: false,
        oauthConfigured: false,
        error:
          'Server OAuth credentials (GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET) are not set yet. Configure them in Vercel Environment Variables or use a Fine-Grained / Classic Token.'
      });
    }

    let body: any = {};
    try {
      body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    } catch {
      body = {};
    }

    const code = String(body.code || '').trim();
    const redirectUri = String(body.redirect_uri || '').trim();

    if (!code) {
      return res.status(400).json({ ok: false, error: 'Missing OAuth authorization code.' });
    }

    try {
      const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          ...(redirectUri ? { redirect_uri: redirectUri } : {})
        })
      });

      const tokenJson: any = await tokenResp.json().catch(() => ({}));
      if (!tokenResp.ok || tokenJson.error || !tokenJson.access_token) {
        return res.status(400).json({
          ok: false,
          error: tokenJson.error_description || tokenJson.error || 'Failed exchanging GitHub OAuth code.'
        });
      }

      // Fetch authenticated user summary to confirm token validity
      const userResp = await fetch('https://api.github.com/user', {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${tokenJson.access_token}`
        }
      });
      const userJson: any = userResp.ok ? await userResp.json().catch(() => null) : null;

      return res.status(200).json({
        ok: true,
        accessToken: tokenJson.access_token,
        scope: tokenJson.scope || '',
        tokenType: tokenJson.token_type || 'bearer',
        user: userJson
          ? {
              login: userJson.login,
              name: userJson.name || userJson.login,
              avatarUrl: userJson.avatar_url,
              htmlUrl: userJson.html_url
            }
          : null
      });
    } catch (err: any) {
      return res.status(500).json({
        ok: false,
        error: err?.message || 'Unexpected error during GitHub OAuth token exchange.'
      });
    }
  }

  return res.status(405).json({ ok: false, error: 'Method not allowed' });
}
