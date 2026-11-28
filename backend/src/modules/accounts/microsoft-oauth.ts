import axios from 'axios';
import { env } from '../../config/env';

export class MicrosoftOAuthService {
  private static readonly SCOPES = [
    'offline_access',
    'https://graph.microsoft.com/Mail.ReadWrite',
    'https://graph.microsoft.com/Mail.Send',
    'https://graph.microsoft.com/User.Read'
  ];

  public static isConfigured(): boolean {
    return Boolean(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_ID.trim().length > 0);
  }

  /**
   * Generate Microsoft OAuth authorization URL.
   */
  public static getAuthUrl(state?: string): string {
    const clientId = process.env.MICROSOFT_CLIENT_ID?.trim() || '';
    if (!clientId) {
      throw new Error('MICROSOFT_OAUTH_NOT_CONFIGURED: Microsoft OAuth client ID is not configured in backend/.env.');
    }

    const redirectUri = process.env.MICROSOFT_REDIRECT_URI || 'http://localhost:5000/api/accounts/oauth/microsoft/callback';

    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      response_mode: 'query',
      scope: this.SCOPES.join(' '),
      state: state || ''
    });

    return `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${params.toString()}`;
  }

  /**
   * Exchange Microsoft authorization code for tokens.
   */
  public static async exchangeCode(code: string): Promise<{
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    email: string;
    name: string;
  }> {
    const clientId = process.env.MICROSOFT_CLIENT_ID || '';
    const clientSecret = process.env.MICROSOFT_CLIENT_SECRET || '';
    const redirectUri = process.env.MICROSOFT_REDIRECT_URI || 'http://localhost:5000/api/accounts/oauth/microsoft/callback';

    const tokenRes = await axios.post(
      'https://login.microsoftonline.com/common/oauth2/v2.0/token',
      new URLSearchParams({
        client_id: clientId,
        scope: this.SCOPES.join(' '),
        code,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        client_secret: clientSecret
      }),
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      }
    );

    const { access_token, refresh_token, expires_in } = tokenRes.data;

    // Fetch user profile from Microsoft Graph
    const profileRes = await axios.get('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${access_token}` }
    });

    const email = profileRes.data.mail || profileRes.data.userPrincipalName;
    const name = profileRes.data.displayName || email;

    return {
      accessToken: access_token,
      refreshToken: refresh_token,
      expiresIn: expires_in,
      email,
      name
    };
  }

  /**
   * Refresh Microsoft Graph access token.
   */
  public static async refreshAccessToken(refreshToken: string): Promise<{
    accessToken: string;
    expiresIn: number;
  }> {
    const clientId = process.env.MICROSOFT_CLIENT_ID || '';
    const clientSecret = process.env.MICROSOFT_CLIENT_SECRET || '';

    const res = await axios.post(
      'https://login.microsoftonline.com/common/oauth2/v2.0/token',
      new URLSearchParams({
        client_id: clientId,
        scope: this.SCOPES.join(' '),
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
        client_secret: clientSecret
      }),
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      }
    );

    return {
      accessToken: res.data.access_token,
      expiresIn: res.data.expires_in
    };
  }
}
