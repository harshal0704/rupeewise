import { beforeAll, describe, expect, it } from 'vitest';
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type CryptoKey,
  type JWTPayload,
} from 'jose';
import { verifyAuth, requireAuth, type AuthRequest } from '@/api/_lib/auth';
import { HttpError } from '@/api/_lib/http';

const ISSUER = 'https://auth.example.test';
const USER_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

let privateKey: CryptoKey;
let otherPrivateKey: CryptoKey;
let localJwks: ReturnType<typeof createLocalJWKSet>;

async function signToken(
  claims: JWTPayload,
  opts: {
    key?: CryptoKey;
    issuer?: string;
    expiresIn?: string | number | null;
  } = {}
): Promise<string> {
  const jwt = new SignJWT(claims)
    .setProtectedHeader({ alg: 'EdDSA', kid: 'test-key-1' })
    .setIssuer(opts.issuer ?? ISSUER)
    .setIssuedAt();

  if (claims.sub === undefined) jwt.setSubject(USER_ID);
  if (opts.expiresIn !== null) {
    jwt.setExpirationTime(opts.expiresIn ?? '1h');
  }
  return jwt.sign(opts.key ?? privateKey);
}

function nodeReq(headers: Record<string, string | undefined>): AuthRequest {
  return { headers } as unknown as AuthRequest;
}

function fetchReq(token?: string): AuthRequest {
  return new Request('https://app.example.test/api/test', {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  }) as unknown as AuthRequest;
}

const options = () => ({ jwks: localJwks, issuer: ISSUER });

beforeAll(async () => {
  const pair = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true });
  privateKey = pair.privateKey as CryptoKey;
  const other = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true });
  otherPrivateKey = other.privateKey as CryptoKey;

  const jwk = await exportJWK(pair.publicKey);
  jwk.kid = 'test-key-1';
  jwk.alg = 'EdDSA';
  jwk.use = 'sig';
  localJwks = createLocalJWKSet({ keys: [jwk] });
});

describe('verifyAuth', () => {
  it('verifies a valid EdDSA JWT against local JWKS and returns userId + email', async () => {
    const token = await signToken({ email: 'asha@example.in' });
    const user = await verifyAuth(fetchReq(token), options());
    expect(user).toEqual({ userId: USER_ID, email: 'asha@example.in' });
  });

  it('accepts Node-style headers as well as Fetch Request headers', async () => {
    const token = await signToken({});
    const user = await verifyAuth(
      nodeReq({ authorization: `bearer   ${token}` }),
      options()
    );
    expect(user).toEqual({ userId: USER_ID });
  });

  it('returns null for missing, malformed, or non-Bearer headers', async () => {
    expect(await verifyAuth(nodeReq({}), options())).toBeNull();
    expect(await verifyAuth(nodeReq({ authorization: 'Basic abc' }), options())).toBeNull();
    expect(await verifyAuth(nodeReq({ authorization: 'Bearer ' }), options())).toBeNull();
    expect(await verifyAuth(fetchReq(), options())).toBeNull();
  });

  it('rejects a token signed by a different key', async () => {
    const forged = await signToken({ email: 'evil@example.in' }, { key: otherPrivateKey });
    expect(await verifyAuth(fetchReq(forged), options())).toBeNull();
  });

  it('rejects expired tokens', async () => {
    const expired = await new SignJWT({})
      .setProtectedHeader({ alg: 'EdDSA', kid: 'test-key-1' })
      .setSubject(USER_ID)
      .setIssuer(ISSUER)
      .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
      .sign(privateKey);
    expect(await verifyAuth(fetchReq(expired), options())).toBeNull();
  });

  it('rejects tokens without an exp claim', async () => {
    const noExp = await signToken({}, { expiresIn: null });
    expect(await verifyAuth(fetchReq(noExp), options())).toBeNull();
  });

  it('rejects tokens from another issuer (including trailing-slash mismatch)', async () => {
    const wrongIssuer = await signToken({}, { issuer: 'https://evil.example.test' });
    expect(await verifyAuth(fetchReq(wrongIssuer), options())).toBeNull();

    const slashIssuer = await signToken({}, { issuer: `${ISSUER}/` });
    const user = await verifyAuth(fetchReq(slashIssuer), options());
    expect(user?.userId).toBe(USER_ID);
  });

  it('accepts NEON_AUTH_URL origin when NEON_AUTH_URL includes a path suffix', async () => {
    const prevUrl = process.env.NEON_AUTH_URL;
    const prevIssuer = process.env.NEON_AUTH_ISSUER;
    process.env.NEON_AUTH_URL = 'https://auth.example.test/neondb/auth';
    delete process.env.NEON_AUTH_ISSUER;
    try {
      const originToken = await signToken({}, { issuer: 'https://auth.example.test' });
      const user = await verifyAuth(fetchReq(originToken), { jwks: localJwks });
      expect(user?.userId).toBe(USER_ID);
    } finally {
      if (prevUrl === undefined) delete process.env.NEON_AUTH_URL;
      else process.env.NEON_AUTH_URL = prevUrl;
      if (prevIssuer === undefined) delete process.env.NEON_AUTH_ISSUER;
      else process.env.NEON_AUTH_ISSUER = prevIssuer;
    }
  });

  it('rejects tokens whose sub is not a UUID', async () => {
    const badSub = await signToken({ sub: 'not-a-uuid' });
    expect(await verifyAuth(fetchReq(badSub), options())).toBeNull();
  });

  it('rejects symmetric-algorithm tokens', async () => {
    const hsToken = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(USER_ID)
      .setIssuer(ISSUER)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('a-very-long-shared-secret-value-for-testing-123456'));
    expect(await verifyAuth(fetchReq(hsToken), options())).toBeNull();
  });

  it('fails closed when auth config (JWKS or issuer) is missing', async () => {
    const token = await signToken({});
    const prevAuthUrl = process.env.NEON_AUTH_URL;
    const prevIssuer = process.env.NEON_AUTH_ISSUER;
    delete process.env.NEON_AUTH_URL;
    delete process.env.NEON_AUTH_ISSUER;
    try {
      await expect(verifyAuth(fetchReq(token), { jwks: localJwks, issuer: ISSUER })).resolves.toEqual({
        userId: USER_ID,
      });
      await expect(verifyAuth(fetchReq(token))).rejects.toMatchObject({ status: 500 });
    } finally {
      if (prevAuthUrl !== undefined) process.env.NEON_AUTH_URL = prevAuthUrl;
      if (prevIssuer !== undefined) process.env.NEON_AUTH_ISSUER = prevIssuer;
    }
  });
});

describe('requireAuth', () => {
  it('returns the authenticated user for a valid token', async () => {
    const token = await signToken({ email: 'user@example.in' });
    await expect(requireAuth(fetchReq(token), options())).resolves.toEqual({
      userId: USER_ID,
      email: 'user@example.in',
    });
  });

  it('throws a 401 HttpError when missing or invalid', async () => {
    await expect(requireAuth(nodeReq({}), options())).rejects.toBeInstanceOf(HttpError);
    await expect(requireAuth(nodeReq({}), options())).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
    });
    const bad = await signToken({}, { key: otherPrivateKey });
    await expect(requireAuth(fetchReq(bad), options())).rejects.toMatchObject({
      status: 401,
    });
  });
});
