/** Logto RP-initiated logout. id_token_hint lets the OP skip the confirm POST. */
export function buildLogtoEndSessionUrl(input: {
  endpoint: string;
  appId: string;
  postLogoutRedirectUri: string;
  idToken?: string | null;
}): string {
  const endpoint = input.endpoint.replace(/\/$/, '');
  const params = new URLSearchParams({
    client_id: input.appId,
    post_logout_redirect_uri: input.postLogoutRedirectUri,
  });
  if (input.idToken) {
    params.set('id_token_hint', input.idToken);
  }
  return `${endpoint}/oidc/session/end?${params.toString()}`;
}
