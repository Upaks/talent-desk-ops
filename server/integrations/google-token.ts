import type { Tx } from "../tenant/tenant";
import type { Keyring } from "../secrets/keyring";
import { readSecrets, writeSecrets } from "../secrets/store";
import type { GoogleApi } from "../v2/calendar-providers";

/** Google access tokens last about an hour; refresh with the stored refresh token when needed. Runs inside a transaction that may read/write the secrets. */
export async function googleAccessToken(tx: Tx, d: { keyring: Keyring; google: Pick<GoogleApi, "refresh"> }, integrationId: string): Promise<string | null> {
  const s = await readSecrets(tx, d.keyring, integrationId);
  if (!s?.refreshToken) return null;
  if (s.accessToken && Number(s.accessTokenExpiresAt) > Date.now() + 60_000) return s.accessToken;
  const t = await d.google.refresh(s.refreshToken);
  const exp = Date.now() + t.expiresInSec * 1000;
  await writeSecrets(tx, d.keyring, integrationId, { accessToken: t.accessToken, accessTokenExpiresAt: String(exp) });
  return t.accessToken;
}
