export interface AuthGateway {
  signIn(redirectUri: string): Promise<void>;
  getAccessToken(resource?: string, organizationId?: string): Promise<string | undefined>;
  getIdToken(): Promise<string | undefined>;
  getIdTokenClaims(): Promise<unknown>;
  clearAllTokens(): Promise<void>;
  endSession(): void | Promise<void>;
  acquireApiToken?(force: boolean): Promise<{ token: string; organizationId: string | null } | null>;
}

export const authGateway: { current: AuthGateway | null } = {
  current: null,
};

export function bindAuthGateway(gateway: AuthGateway | null): void {
  authGateway.current = gateway;
}
