import { useCallback, useEffect, useState } from 'react';
import {
  exchangeSsoAssertion,
  inspectAuthCrypto,
  issueSsoAssertion,
  loginIdPw,
  requestEmailOtpApi,
  rotatePiiIv,
  unlockAccountApi,
  verifyEmailOtpApi,
  type AuthTokenResult,
  type CryptoAuditRow,
  type OtpRequestResult,
  type SsoAssertionResult,
} from './authClient';

interface AuthSecurityTabProps {
  spatialOnline: boolean;
}

export function AuthSecurityTab({ spatialOnline }: AuthSecurityTabProps) {
  const [loginId, setLoginId] = useState('operator01');
  const [password, setPassword] = useState('Spatial#2026!');
  const [otpEmail, setOtpEmail] = useState('operator01@example.invalid');
  const [otpCode, setOtpCode] = useState('');
  const [otpIssued, setOtpIssued] = useState<OtpRequestResult | null>(null);
  const [ssoAssertion, setSsoAssertion] = useState<SsoAssertionResult | null>(null);

  const [session, setSession] = useState<AuthTokenResult | null>(null);
  const [statusLog, setStatusLog] = useState<string>('단일 통합 계정 테이블(auth_accounts) · AES-256-GCM + HMAC Blind Index 대기 중');
  const [isError, setIsError] = useState(false);
  const [auditRows, setAuditRows] = useState<CryptoAuditRow[]>([]);

  const refreshInspector = useCallback(async () => {
    const rows = await inspectAuthCrypto(spatialOnline);
    setAuditRows(rows);
  }, [spatialOnline]);

  useEffect(() => {
    refreshInspector();
  }, [refreshInspector]);

  const handleLogin = async (overrideId?: string, overridePwd?: string) => {
    const res = await loginIdPw(overrideId ?? loginId, overridePwd ?? password, spatialOnline);
    if (res.ok && res.data) {
      setSession(res.data);
      setIsError(false);
      setStatusLog(`[200 OK · ID/PW] ${res.data.loginId} (${res.data.message})`);
    } else {
      setIsError(true);
      setStatusLog(`[HTTP ${res.status}] ${res.error}`);
    }
    await refreshInspector();
  };

  const handleUnlock = async () => {
    await unlockAccountApi(loginId, spatialOnline);
    setIsError(false);
    setStatusLog(`[UNLOCK] ${loginId} 계정 잠금 해제 및 실패 카운트 초기화 완료`);
    await refreshInspector();
  };

  const handleIssueSso = async () => {
    const res = await issueSsoAssertion(spatialOnline);
    setSsoAssertion(res);
    setIsError(false);
    setStatusLog(`[SSO IdP] 1회성 Nonce(${res.nonce.slice(0, 12)}...) 서명 Assertion 발급 완료`);
  };

  const handleExchangeSso = async () => {
    if (!ssoAssertion) return;
    const res = await exchangeSsoAssertion(ssoAssertion.assertionToken, spatialOnline);
    if (res.ok && res.data) {
      setSession(res.data);
      setIsError(false);
      setStatusLog(`[200 OK · SSO] ${res.data.loginId} 인증 완료 (Nonce 소비됨 — 동일 토큰 재전송 시 409 차단)`);
    } else {
      setIsError(true);
      setStatusLog(`[HTTP ${res.status}] ${res.error}`);
    }
    await refreshInspector();
  };

  const handleRequestOtp = async () => {
    const res = await requestEmailOtpApi(otpEmail, spatialOnline);
    if (res.ok && res.data) {
      setOtpIssued(res.data);
      if (res.data.mockInboxCode) setOtpCode(res.data.mockInboxCode);
      setIsError(false);
      setStatusLog(`[OTP 발급] ${res.data.maskedEmail} → Mock 메일함 코드: ${res.data.mockInboxCode ?? '******'} (60초 쿨다운 · 5분 TTL)`);
    } else {
      setIsError(true);
      setStatusLog(`[HTTP ${res.status}] ${res.error}`);
    }
  };

  const handleVerifyOtp = async () => {
    const res = await verifyEmailOtpApi(otpEmail, otpCode, spatialOnline);
    if (res.ok && res.data) {
      setSession(res.data);
      setIsError(false);
      setStatusLog(`[200 OK · EMAIL_OTP] ${res.data.loginId} 원자적 1회 소비 인증 성공`);
    } else {
      setIsError(true);
      setStatusLog(`[HTTP ${res.status}] ${res.error}`);
    }
    await refreshInspector();
  };

  const handleRotateIv = async (targetLoginId: string) => {
    const updated = await rotatePiiIv(targetLoginId, spatialOnline);
    setIsError(false);
    setStatusLog(`[AES-256-GCM IV 로테이션] ${updated.loginId}: 새 암호문 발급 완료 (HMAC Blind Index ${updated.emailBlindIndexPrefix} 불변 확인)`);
    await refreshInspector();
  };

  return (
    <div role="tabpanel" id="mon-panel-auth" aria-labelledby="mon-tab-auth" className="mon-grid">
      <section className="mon-card">
        <h3>1. ID/PW 통합 인증 (더미 해시 · Shadow 카운터 · 5회 잠금)</h3>
        <div className="archive-controls" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input
              aria-label="로그인 아이디"
              value={loginId}
              onChange={(e) => setLoginId(e.target.value)}
              placeholder="operator01 / resetuser01"
              style={{ padding: '7px 10px', borderRadius: 7, border: '1px solid rgba(148,163,184,0.25)', background: '#060b16', color: '#f8fafc' }}
            />
            <input
              aria-label="비밀번호"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ padding: '7px 10px', borderRadius: 7, border: '1px solid rgba(148,163,184,0.25)', background: '#060b16', color: '#f8fafc' }}
            />
          </div>
          <div className="archive-controls">
            <button type="button" onClick={() => handleLogin()}>ID/PW 로그인</button>
            <button type="button" className="ghost-btn" onClick={() => handleLogin(loginId, 'WrongPwd#000')}>오류 비밀번호(+1)</button>
            <button type="button" className="ghost-btn" onClick={() => handleLogin('ghost-id-404', 'WrongPwd#000')}>미존재 ID Shadow 테스트</button>
            <button type="button" className="ghost-btn" onClick={handleUnlock}>잠금 해제</button>
          </div>
        </div>
      </section>

      <section className="mon-card">
        <h3>2. SSO 1회성 Nonce 교환 &amp; 3. 스코프 HMAC 이메일 OTP</h3>
        <div className="archive-controls">
          <button type="button" onClick={handleIssueSso}>SSO Assertion 발급</button>
          <button type="button" className="ghost-btn" disabled={!ssoAssertion} onClick={handleExchangeSso}>
            {ssoAssertion ? 'SSO 교환 (2회 클릭 시 409 리플레이 차단)' : '먼저 Assertion 발급'}
          </button>
        </div>
        <div className="archive-controls" style={{ marginTop: 10 }}>
          <input
            aria-label="OTP 이메일"
            value={otpEmail}
            onChange={(e) => setOtpEmail(e.target.value)}
            style={{ padding: '7px 10px', borderRadius: 7, border: '1px solid rgba(148,163,184,0.25)', background: '#060b16', color: '#f8fafc', minWidth: 210 }}
          />
          <button type="button" onClick={handleRequestOtp}>OTP 발급 (Mock 메일함)</button>
          <input
            aria-label="6자리 OTP 코드"
            value={otpCode}
            onChange={(e) => setOtpCode(e.target.value)}
            placeholder="6자리 코드"
            style={{ width: 100, padding: '7px 10px', borderRadius: 7, border: '1px solid rgba(148,163,184,0.25)', background: '#060b16', color: '#f8fafc' }}
          />
          <button type="button" className="ghost-btn" disabled={!otpIssued && !otpCode} onClick={handleVerifyOtp}>
            OTP 검증 (1회 소비)
          </button>
        </div>
      </section>

      <section className="mon-card span-2">
        <div className="row-between">
          <h3>단일 통합 계정 테이블 (`auth_accounts`) PII 암복호화 · Blind Index 인스펙터</h3>
          {session && (
            <span className="badge-ok">
              활성 세션: {session.loginId} · {session.authMethod} · {session.maskedEmail}
            </span>
          )}
        </div>
        <div
          className="prune-result"
          style={{
            marginTop: 6,
            marginBottom: 12,
            borderLeftColor: isError ? '#ef4444' : '#34d399',
          }}
        >
          <div className="mono">{statusLog}</div>
        </div>

        <div className="table-scroll">
          <table className="mon-table">
            <thead>
              <tr>
                <th>login_id / sso_subject</th>
                <th>상태 (실패)</th>
                <th>마스킹 이메일</th>
                <th>email_enc (AES-256-GCM 랜덤 IV)</th>
                <th>email_blind_index (HMAC)</th>
                <th>password_hash</th>
                <th>IV 로테이션</th>
              </tr>
            </thead>
            <tbody>
              {auditRows.map((row) => (
                <tr key={row.loginId}>
                  <td className="mono">
                    <strong>{row.loginId}</strong>
                    {row.ssoSubject && <div className="sub-path">SSO: {row.ssoSubject}</div>}
                  </td>
                  <td>
                    <span className={row.status === 'ACTIVE' ? 'badge-ok' : 'badge-err'}>
                      {row.status} ({row.failedAttempts}/5)
                    </span>
                  </td>
                  <td className="mono">{row.maskedEmail}</td>
                  <td className="mono" title={row.emailCiphertextEnvelope}>
                    {row.emailCiphertextEnvelope.slice(0, 32)}...
                  </td>
                  <td className="mono">{row.emailBlindIndexPrefix}</td>
                  <td className="mono">{row.passwordHashAlgorithm}</td>
                  <td>
                    <button type="button" className="mini-btn ghost-btn" onClick={() => handleRotateIv(row.loginId)}>
                      🔄 IV 재암호화
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
