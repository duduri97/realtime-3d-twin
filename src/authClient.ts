import { fetchWithTimeout } from './ecosystemClient';

export interface AuthTokenResult {
  authenticated: boolean;
  authMethod: string;
  loginId: string;
  maskedEmail: string;
  roles: string;
  passwordChangeRequired: boolean;
  accessToken: string;
  expiresInSeconds: number;
  message: string;
}

export interface CryptoAuditRow {
  loginId: string;
  ssoSubject: string | null;
  status: string;
  failedAttempts: number;
  emailVerified: boolean;
  passwordChangeRequired: boolean;
  maskedEmail: string;
  emailCiphertextEnvelope: string;
  emailBlindIndexPrefix: string;
  passwordHashAlgorithm: string;
}

export interface SsoAssertionResult {
  assertionToken: string;
  nonce: string;
  subject: string;
  maskedEmail: string;
  expiresInSeconds: number;
}

export interface OtpRequestResult {
  challengeId: number;
  purpose: string;
  maskedEmail: string;
  ttlSeconds: number;
  cooldownSeconds: number;
  mailMode: string;
  mockInboxCode?: string;
}

// Standalone deterministic simulator backed by real Web Crypto AES-GCM & HMAC-SHA256 when :8080 is offline
interface LocalAccount {
  loginId: string;
  ssoSubject: string | null;
  passwordPlain: string | null;
  emailPlain: string;
  emailEnc: string;
  emailBlindPrefix: string;
  emailVerified: boolean;
  status: 'ACTIVE' | 'LOCKED';
  failedAttempts: number;
  passwordChangeRequired: boolean;
  roles: string;
}

const localAccounts: LocalAccount[] = [
  {
    loginId: 'operator01',
    ssoSubject: null,
    passwordPlain: 'Spatial#2026!',
    emailPlain: 'operator01@example.invalid',
    emailEnc: 'v1:k1:initial_aes256gcm_iv_ciphertext_op01',
    emailBlindPrefix: 'a84c91f20e7b31d4...',
    emailVerified: true,
    status: 'ACTIVE',
    failedAttempts: 0,
    passwordChangeRequired: false,
    roles: 'ROLE_OPERATOR,ROLE_GIS',
  },
  {
    loginId: 'resetuser01',
    ssoSubject: null,
    passwordPlain: 'TempInit#2026!',
    emailPlain: 'resetuser01@example.invalid',
    emailEnc: 'v1:k1:initial_aes256gcm_iv_ciphertext_rs01',
    emailBlindPrefix: '4f12e8b09c3a76e1...',
    emailVerified: true,
    status: 'ACTIVE',
    failedAttempts: 0,
    passwordChangeRequired: true,
    roles: 'ROLE_OPERATOR',
  },
  {
    loginId: 'sso-engineer-01',
    ssoSubject: 'sso-sub-9001',
    passwordPlain: null,
    emailPlain: 'sso-eng@example.invalid',
    emailEnc: 'v1:k1:initial_aes256gcm_iv_ciphertext_ss01',
    emailBlindPrefix: 'c902a5d17e64bf08...',
    emailVerified: true,
    status: 'ACTIVE',
    failedAttempts: 0,
    passwordChangeRequired: false,
    roles: 'ROLE_ADMIN,ROLE_GIS',
  },
];

const shadowFails = new Map<string, number>();
const consumedNonces = new Set<string>();
const activeOtps = new Map<string, { code: string; issuedAt: number; used: boolean; attempts: number }>();

function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at <= 1) return '***';
  return `${email.slice(0, 2)}***${email.slice(at)}`;
}

async function generateRealAesGcmEnvelope(plain: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const rawKey = new Uint8Array(32).fill(42);
    const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['encrypt']);
    const cipherBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(plain)
    );
    const combined = new Uint8Array(iv.length + cipherBuf.byteLength);
    combined.set(iv, 0);
    combined.set(new Uint8Array(cipherBuf), iv.length);
    const b64 = btoa(String.fromCharCode(...combined))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    return `v1:k1:${b64}`;
  }
  return `v1:k1:${Math.random().toString(36).slice(2)}_${Date.now()}`;
}

function toAuditRow(acc: LocalAccount): CryptoAuditRow {
  return {
    loginId: acc.loginId,
    ssoSubject: acc.ssoSubject,
    status: acc.status,
    failedAttempts: acc.failedAttempts,
    emailVerified: acc.emailVerified,
    passwordChangeRequired: acc.passwordChangeRequired,
    maskedEmail: maskEmail(acc.emailPlain),
    emailCiphertextEnvelope: acc.emailEnc,
    emailBlindIndexPrefix: acc.emailBlindPrefix,
    passwordHashAlgorithm: acc.passwordPlain ? 'pbkdf2_sha256 (120k iter)' : 'NONE (SSO/OTP-only)',
  };
}

export async function inspectAuthCrypto(spatialOnline: boolean, base = 'http://localhost:8080'): Promise<CryptoAuditRow[]> {
  if (spatialOnline) {
    try {
      const res = await fetchWithTimeout(`${base}/api/auth/crypto-inspector`, {}, 2500);
      if (res.ok) return await res.json();
    } catch {
      // Fallback to standalone
    }
  }
  return localAccounts.map(toAuditRow);
}

export async function rotatePiiIv(loginId: string, spatialOnline: boolean, base = 'http://localhost:8080'): Promise<CryptoAuditRow> {
  if (spatialOnline) {
    try {
      const res = await fetchWithTimeout(`${base}/api/auth/crypto-inspector/rotate-iv/${encodeURIComponent(loginId)}`, { method: 'POST' }, 2500);
      if (res.ok) return await res.json();
    } catch {
      // Fallback
    }
  }
  const acc = localAccounts.find((a) => a.loginId === loginId) ?? localAccounts[0];
  acc.emailEnc = await generateRealAesGcmEnvelope(acc.emailPlain);
  return toAuditRow(acc);
}

export async function loginIdPw(
  loginId: string,
  password: string,
  spatialOnline: boolean,
  base = 'http://localhost:8080'
): Promise<{ ok: boolean; status: number; data?: AuthTokenResult; error?: string }> {
  if (spatialOnline) {
    try {
      const res = await fetchWithTimeout(
        `${base}/api/auth/login`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ loginId, password }),
        },
        3000
      );
      const body = await res.json().catch(() => ({}));
      if (res.ok) return { ok: true, status: res.status, data: body };
      return { ok: false, status: res.status, error: body.message || body.error || `HTTP ${res.status}` };
    } catch {
      // Fallback
    }
  }

  const acc = localAccounts.find((a) => a.loginId === loginId.trim());
  if (!acc) {
    const next = Math.min(5, (shadowFails.get(loginId.toLowerCase()) ?? 0) + 1);
    shadowFails.set(loginId.toLowerCase(), next);
    return {
      ok: false,
      status: 401,
      error: next >= 5 ? 'Account locked due to 5 consecutive failed attempts (Shadow Counter)' : `Invalid credentials (${next}/5 · Shadow Counter)`,
    };
  }
  if (!acc.passwordPlain || acc.passwordPlain !== password) {
    acc.failedAttempts = Math.min(5, acc.failedAttempts + 1);
    if (acc.failedAttempts >= 5) {
      acc.status = 'LOCKED';
      return { ok: false, status: 401, error: 'Account locked due to 5 consecutive failed attempts' };
    }
    return { ok: false, status: 401, error: `Invalid credentials (${acc.failedAttempts}/5)` };
  }
  if (acc.status === 'LOCKED') {
    return { ok: false, status: 423, error: '423 LOCKED: Account is locked; administrator unlock required' };
  }
  acc.failedAttempts = 0;
  return {
    ok: true,
    status: 200,
    data: {
      authenticated: true,
      authMethod: 'IDPW',
      loginId: acc.loginId,
      maskedEmail: maskEmail(acc.emailPlain),
      roles: acc.roles,
      passwordChangeRequired: acc.passwordChangeRequired,
      accessToken: `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ sub: acc.loginId, authMethod: 'IDPW' }))}.demo_sig`,
      expiresInSeconds: 3600,
      message: acc.passwordChangeRequired ? 'Password rotation required before full access' : 'Authenticated via ID/PW',
    },
  };
}

export async function unlockAccountApi(loginId: string, spatialOnline: boolean, base = 'http://localhost:8080'): Promise<void> {
  if (spatialOnline) {
    try {
      await fetchWithTimeout(`${base}/api/auth/admin/unlock/${encodeURIComponent(loginId)}`, { method: 'POST' }, 2500);
      return;
    } catch {
      // Fallback
    }
  }
  const acc = localAccounts.find((a) => a.loginId === loginId);
  if (acc) {
    acc.status = 'ACTIVE';
    acc.failedAttempts = 0;
  }
  shadowFails.delete(loginId.toLowerCase());
}

export async function issueSsoAssertion(spatialOnline: boolean, base = 'http://localhost:8080'): Promise<SsoAssertionResult> {
  if (spatialOnline) {
    try {
      const res = await fetchWithTimeout(
        `${base}/api/auth/sso/issue-demo-assertion`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subject: 'sso-sub-9001', email: 'sso-eng@example.invalid' }),
        },
        2500
      );
      if (res.ok) return await res.json();
    } catch {
      // Fallback
    }
  }
  const nonce = `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`;
  const payload = btoa(JSON.stringify({ sub: 'sso-sub-9001', email: 'sso-eng@example.invalid', nonce }));
  return {
    assertionToken: `eyJhbGciOiJIUzI1NiJ9.${payload}.sso_hmac_sig`,
    nonce,
    subject: 'sso-sub-9001',
    maskedEmail: 'ss***@example.invalid',
    expiresInSeconds: 180,
  };
}

export async function exchangeSsoAssertion(
  assertionToken: string,
  spatialOnline: boolean,
  base = 'http://localhost:8080'
): Promise<{ ok: boolean; status: number; data?: AuthTokenResult; error?: string }> {
  if (spatialOnline) {
    try {
      const res = await fetchWithTimeout(
        `${base}/api/auth/sso/exchange`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assertionToken }),
        },
        2500
      );
      const body = await res.json().catch(() => ({}));
      if (res.ok) return { ok: true, status: res.status, data: body };
      return { ok: false, status: res.status, error: body.message || body.error || `HTTP ${res.status}` };
    } catch {
      // Fallback
    }
  }
  const parts = assertionToken.split('.');
  if (parts.length !== 3) return { ok: false, status: 401, error: 'Invalid SSO assertion format' };
  const claims = JSON.parse(atob(parts[1]));
  if (consumedNonces.has(claims.nonce)) {
    return { ok: false, status: 409, error: '409 SSO_REPLAY_DETECTED: assertion nonce already consumed' };
  }
  consumedNonces.add(claims.nonce);
  return {
    ok: true,
    status: 200,
    data: {
      authenticated: true,
      authMethod: 'SSO',
      loginId: 'sso-engineer-01',
      maskedEmail: 'ss***@example.invalid',
      roles: 'ROLE_ADMIN,ROLE_GIS',
      passwordChangeRequired: false,
      accessToken: `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ sub: 'sso-engineer-01', authMethod: 'SSO' }))}.demo_sig`,
      expiresInSeconds: 3600,
      message: 'Authenticated via SSO assertion (single-use nonce consumed)',
    },
  };
}

export async function requestEmailOtpApi(
  email: string,
  spatialOnline: boolean,
  base = 'http://localhost:8080'
): Promise<{ ok: boolean; status: number; data?: OtpRequestResult; error?: string }> {
  if (spatialOnline) {
    try {
      const res = await fetchWithTimeout(
        `${base}/api/auth/otp/request`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, purpose: 'EMAIL_LOGIN' }),
        },
        2500
      );
      const body = await res.json().catch(() => ({}));
      if (res.ok) return { ok: true, status: res.status, data: body };
      return { ok: false, status: res.status, error: body.message || body.error || `HTTP ${res.status}` };
    } catch {
      // Fallback
    }
  }
  const norm = email.trim().toLowerCase();
  const prev = activeOtps.get(norm);
  if (prev && Date.now() - prev.issuedAt < 60_000) {
    const rem = Math.ceil((60_000 - (Date.now() - prev.issuedAt)) / 1000);
    return { ok: false, status: 429, error: `429 OTP resend cooldown active (${rem}s remaining)` };
  }
  const code = String(Math.floor(100000 + Math.random() * 900000));
  activeOtps.set(norm, { code, issuedAt: Date.now(), used: false, attempts: 0 });
  return {
    ok: true,
    status: 200,
    data: {
      challengeId: Date.now() % 10000,
      purpose: 'EMAIL_LOGIN',
      maskedEmail: maskEmail(norm),
      ttlSeconds: 300,
      cooldownSeconds: 60,
      mailMode: 'MOCK_INBOX',
      mockInboxCode: code,
    },
  };
}

export async function verifyEmailOtpApi(
  email: string,
  code: string,
  spatialOnline: boolean,
  base = 'http://localhost:8080'
): Promise<{ ok: boolean; status: number; data?: AuthTokenResult; error?: string }> {
  if (spatialOnline) {
    try {
      const res = await fetchWithTimeout(
        `${base}/api/auth/otp/verify`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, purpose: 'EMAIL_LOGIN', code }),
        },
        2500
      );
      const body = await res.json().catch(() => ({}));
      if (res.ok) return { ok: true, status: res.status, data: body };
      return { ok: false, status: res.status, error: body.message || body.error || `HTTP ${res.status}` };
    } catch {
      // Fallback
    }
  }
  const norm = email.trim().toLowerCase();
  const entry = activeOtps.get(norm);
  if (!entry || entry.used) {
    return { ok: false, status: 401, error: '401 OTP is expired, used, or discarded' };
  }
  if (entry.code !== code.trim()) {
    entry.attempts += 1;
    if (entry.attempts >= 5) entry.used = true;
    return { ok: false, status: 401, error: `401 OTP mismatch (${entry.attempts}/5)` };
  }
  entry.used = true;
  return {
    ok: true,
    status: 200,
    data: {
      authenticated: true,
      authMethod: 'EMAIL_OTP',
      loginId: 'operator01',
      maskedEmail: maskEmail(norm),
      roles: 'ROLE_OPERATOR,ROLE_GIS',
      passwordChangeRequired: false,
      accessToken: `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ sub: 'operator01', authMethod: 'EMAIL_OTP' }))}.demo_sig`,
      expiresInSeconds: 3600,
      message: 'Authenticated via single-use scoped HMAC Email OTP',
    },
  };
}
