import React, { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  QrCode,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { userCognitoAuth } from '../core/userAuth';
import { EVENTS } from '../data/mockData';
import { AppBar } from '../components/ui/AppBar';
import { Banner, Button, PermissionSheet, StatusBadge } from '../components/ui/Primitives';

/* ── Welcome Screen ───────────────────────────────────────────────── */
export const WelcomeScreen: React.FC = () => {
  const { pushOverlay, continueAsGuest, clearOverlays } = useApp();

  return (
    <div className="flex-1 flex flex-col md:flex-row min-h-0" style={{ background: 'var(--bg)' }}>
      <div className="relative h-[44%] min-h-[240px] md:h-full md:w-[54%] overflow-hidden">
        <img
          src="/images/hero-festival.jpg"
          alt="Solstice Pulse outdoor winter light show"
          className="w-full h-full object-cover"
        />
        <div
          className="absolute inset-0 md:hidden"
          style={{
            background:
              'linear-gradient(180deg, rgba(9,19,43,0.12) 0%, rgba(9,19,43,0.55) 70%, var(--bg) 100%)',
          }}
        />
        <div className="absolute top-5 start-5 flex items-center gap-2.5 text-white">
          <span
            className="w-10 h-10 rounded-[13px] flex items-center justify-center"
            style={{ background: 'var(--brand-gradient)', boxShadow: '0 6px 18px var(--primary-glow)' }}
          >
            <Sparkles className="w-5 h-5" />
          </span>
          <span className="font-display text-[20px] font-bold tracking-tight">OptiCrowd</span>
        </div>
      </div>

      <main className="flex-1 flex flex-col justify-between md:justify-center px-[var(--gutter)] md:px-12 pb-7 pt-2 md:py-10 overflow-y-auto oc-scroll">
        <div className="max-w-[440px] w-full mx-auto flex flex-col justify-between md:justify-center gap-6">
        <div className="space-y-2">
          <StatusBadge label="Attendee App · Browser Fallback Ready" tone="primary" />
          <h1 className="text-[28px] font-extrabold leading-tight tracking-tight" style={{ color: 'var(--text)' }}>
            Be part of the living sky
          </h1>
          <p className="text-[15px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Join synchronized crowd light shows in seconds, order warm snacks without losing your
            spot, and keep passes ready — day or night.
          </p>
        </div>

        <div className="space-y-2.5 pt-5">
          <Button
            fullWidth
            onClick={() => {
              continueAsGuest();
              pushOverlay({ type: 'join' });
            }}
          >
            Continue as Guest (No Sign-Up)
          </Button>
          <div className="grid grid-cols-2 gap-2.5">
            <Button
              variant="secondary"
              size="md"
              onClick={() => pushOverlay({ type: 'auth', mode: 'signup' })}
            >
              Sign Up
            </Button>
            <Button
              variant="outline"
              size="md"
              onClick={() => pushOverlay({ type: 'auth', mode: 'login' })}
            >
              Log In
            </Button>
          </div>
          <button
            type="button"
            onClick={clearOverlays}
            className="w-full min-h-[40px] text-[13px] font-semibold cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            Skip to active event hub
          </button>
        </div>
        </div>
      </main>
    </div>
  );
};

/* ── Sign Up / Log In Screen (Real AWS Cognito) ─────────────────────── */
export const AuthScreen: React.FC<{ mode: 'login' | 'signup' }> = ({ mode }) => {
  const { popOverlay, loginAsMember, replaceOverlay } = useApp();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string | null>(null);
  const [forgotStep, setForgotStep] = useState<'none' | 'request' | 'confirm'>('none');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters (uppercase, lowercase, number, symbol).');
      return;
    }
    if (mode === 'signup' && password !== confirmPw) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        const res = await userCognitoAuth.signUp(trimmedEmail, password, name.trim());
        if (res.userConfirmed) {
          const signInRes = await userCognitoAuth.signIn(trimmedEmail, password);
          if (signInRes.status === 'AUTHENTICATED') {
            loginAsMember(signInRes.session.displayName, signInRes.session.email);
            popOverlay();
          }
        } else {
          setPendingVerifyEmail(res.username);
          setNotice(`Verification code sent to ${res.username}.`);
        }
      } else {
        const signInRes = await userCognitoAuth.signIn(trimmedEmail, password);
        if (signInRes.status === 'NEW_PASSWORD_REQUIRED') {
          setError('Password reset required — use Forgot password below.');
        } else {
          loginAsMember(signInRes.session.displayName, signInRes.session.email);
          popOverlay();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingVerifyEmail) return;
    setError(null);
    setLoading(true);
    try {
      await userCognitoAuth.confirmSignUp(pendingVerifyEmail, verifyCode);
      const res = await userCognitoAuth.signIn(pendingVerifyEmail, password);
      if (res.status === 'AUTHENTICATED') {
        loginAsMember(res.session.displayName, res.session.email);
        popOverlay();
        return;
      }
      setPendingVerifyEmail(null);
      setNotice('Email verified! Sign in below.');
      replaceOverlay({ type: 'auth', mode: 'login' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await userCognitoAuth.forgotPassword(email);
      setForgotStep('confirm');
      setNotice(`Reset code sent to ${email.trim().toLowerCase()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start password reset.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await userCognitoAuth.confirmForgotPassword(email, resetCode, newPassword);
      setForgotStep('none');
      setResetCode('');
      setNewPassword('');
      setNotice('Password updated! Log in with your new password.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm password reset.');
    } finally {
      setLoading(false);
    }
  };

  const title = pendingVerifyEmail
    ? 'Verify Email'
    : forgotStep !== 'none'
      ? 'Reset Password'
      : mode === 'login'
        ? 'Log In'
        : 'Create Account';

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title={title} onBack={popOverlay} />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6">
        <div className="oc-container-form space-y-4">
        <Banner
          tone="info"
          compact
          message="Your OptiCrowd Cognito account syncs your name and live event passes across devices."
        />

        {error && <Banner tone="error" compact message={error} />}
        {notice && <Banner tone="success" compact message={notice} />}

        {pendingVerifyEmail ? (
          <form onSubmit={(e) => void handleVerifyEmail(e)} className="space-y-3.5">
            <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              Enter the 6-digit confirmation code sent to <strong>{pendingVerifyEmail}</strong>.
            </p>
            <input
              type="text"
              inputMode="numeric"
              required
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value)}
              placeholder="6-digit code"
              className="w-full min-h-[48px] px-3.5 rounded-[14px] text-[16px] font-mono tracking-widest"
              style={{ background: 'var(--surface)', border: '1.5px solid var(--border)', color: 'var(--text)' }}
            />
            <Button type="submit" fullWidth loading={loading}>
              Verify Email &amp; Sign In
            </Button>
            <Button
              type="button"
              variant="ghost"
              fullWidth
              onClick={() => void userCognitoAuth.resendConfirmationCode(pendingVerifyEmail).then(() => setNotice('Sent a fresh code.')).catch((err) => setError(err instanceof Error ? err.message : 'Resend failed'))}
            >
              Resend Verification Code
            </Button>
          </form>
        ) : forgotStep === 'request' ? (
          <form onSubmit={(e) => void handleForgotRequest(e)} className="space-y-3.5">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Account email"
              className="w-full min-h-[48px] px-3.5 rounded-[14px] text-[15px]"
              style={{ background: 'var(--surface)', border: '1.5px solid var(--border)', color: 'var(--text)' }}
            />
            <Button type="submit" fullWidth loading={loading}>
              Send Reset Code
            </Button>
            <Button type="button" variant="ghost" fullWidth onClick={() => setForgotStep('none')}>
              Back to Log In
            </Button>
          </form>
        ) : forgotStep === 'confirm' ? (
          <form onSubmit={(e) => void handleForgotConfirm(e)} className="space-y-3.5">
            <input
              type="text"
              inputMode="numeric"
              required
              value={resetCode}
              onChange={(e) => setResetCode(e.target.value)}
              placeholder="6-digit email code"
              className="w-full min-h-[48px] px-3.5 rounded-[14px] text-[15px] font-mono"
              style={{ background: 'var(--surface)', border: '1.5px solid var(--border)', color: 'var(--text)' }}
            />
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (8+ chars, A-Z, a-z, 0-9, symbol)"
              className="w-full min-h-[48px] px-3.5 rounded-[14px] text-[15px]"
              style={{ background: 'var(--surface)', border: '1.5px solid var(--border)', color: 'var(--text)' }}
            />
            <Button type="submit" fullWidth loading={loading}>
              Save New Password
            </Button>
          </form>
        ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5" noValidate>
          {mode === 'signup' && (
            <div className="space-y-1">
              <label htmlFor="auth-name" className="text-[13px] font-bold">
                Display name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Maya Patel"
                className="w-full min-h-[48px] px-3.5 rounded-[14px] text-[15px]"
                style={{
                  background: 'var(--surface)',
                  border: '1.5px solid var(--border)',
                  color: 'var(--text)',
                }}
              />
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="auth-contact" className="text-[13px] font-bold">
              Email address
            </label>
            <input
              id="auth-contact"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@domain.com"
              className="w-full min-h-[48px] px-3.5 rounded-[14px] text-[15px]"
              style={{
                background: 'var(--surface)',
                border: '1.5px solid var(--border)',
                color: 'var(--text)',
              }}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="auth-secret" className="text-[13px] font-bold">
              Password
            </label>
            <div
              className="flex items-center rounded-[14px] pe-1"
              style={{ background: 'var(--surface)', border: '1.5px solid var(--border)' }}
            >
              <input
                id="auth-secret"
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? '8+ chars (A-Z, a-z, 0-9, symbol)' : 'Enter password'}
                className="flex-1 min-h-[48px] px-3.5 bg-transparent outline-none text-[15px]"
              />
              <button
                type="button"
                onClick={() => setShowPw((s) => !s)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
                className="w-10 h-10 flex items-center justify-center rounded-full cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {mode === 'signup' && (
            <div className="space-y-1">
              <label htmlFor="auth-confirm" className="text-[13px] font-bold">
                Confirm password
              </label>
              <input
                id="auth-confirm"
                type="password"
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                placeholder="Repeat password"
                className="w-full min-h-[48px] px-3.5 rounded-[14px] text-[15px]"
                style={{ background: 'var(--surface)', border: '1.5px solid var(--border)', color: 'var(--text)' }}
              />
            </div>
          )}

          <div className="pt-2 space-y-2.5">
            <Button type="submit" fullWidth loading={loading}>
              {mode === 'login' ? 'Log In' : 'Create Account'}
            </Button>

            {mode === 'login' && (
              <button
                type="button"
                onClick={() => { setForgotStep('request'); setError(null); setNotice(null); }}
                className="w-full min-h-[40px] text-[13px] font-semibold cursor-pointer"
                style={{ color: 'var(--primary-ink)' }}
              >
                Forgot password? Reset via email
              </button>
            )}

            <Button
              type="button"
              variant="ghost"
              fullWidth
              onClick={() =>
                replaceOverlay({ type: 'auth', mode: mode === 'login' ? 'signup' : 'login' })
              }
            >
              {mode === 'login' ? 'Need an account? Sign Up' : 'Already have an account? Log In'}
            </Button>
          </div>
        </form>
        )}
        </div>
      </main>
    </div>
  );
};

/* ── Join Event Screen (QR request + manual code fallback) ────────── */
export const JoinEventScreen: React.FC = () => {
  const { popOverlay, pushOverlay, updateSettings, toast } = useApp();
  const [code, setCode] = useState('SOL-2026');
  const [error, setError] = useState<string | null>(null);
  const [scanSheetOpen, setScanSheetOpen] = useState(false);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    const found = EVENTS.find((ev) => ev.code.toUpperCase() === cleaned);
    if (!found) {
      setError('Event code not found. Try SOL-2026, AUR-118, or LNT-209.');
      return;
    }
    setError(null);
    pushOverlay({ type: 'confirm-event', eventId: found.id });
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Join Event" onBack={popOverlay} />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6">
        <div className="oc-container-form space-y-5">
        <button
          type="button"
          onClick={() => setScanSheetOpen(true)}
          className="w-full py-7 flex flex-col items-center text-center gap-2.5 cursor-pointer"
          style={{
            borderTop: '1.5px dashed var(--primary)',
            borderBottom: '1.5px dashed var(--primary)',
          }}
        >
          <span
            className="w-14 h-14 rounded-2xl flex items-center justify-center"
            style={{ background: 'var(--primary-soft)', color: 'var(--primary-ink)' }}
          >
            <QrCode className="w-7 h-7" />
          </span>
          <h2 className="text-[17px] font-bold" style={{ color: 'var(--text)' }}>
            Scan Event QR Code
          </h2>
          <p className="text-[13px] max-w-[240px]" style={{ color: 'var(--text-secondary)' }}>
            Camera access is requested only when you tap to scan venue posters or passes.
          </p>
        </button>

        <form onSubmit={handleJoin} className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="event-code" className="text-[14px] font-bold">
              Or enter event code manually
            </label>
            <input
              id="event-code"
              type="text"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setError(null);
              }}
              placeholder="SOL-2026"
              className="w-full min-h-[52px] px-4 rounded-[14px] text-[16px] font-mono font-bold uppercase tracking-wider"
              style={{
                background: 'var(--surface)',
                border: '1.5px solid var(--border-strong)',
                color: 'var(--text)',
              }}
            />
            <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
              Demo codes: SOL-2026, AUR-118, LNT-209
            </p>
          </div>
          {error && <Banner tone="error" compact message={error} />}
          <Button type="submit" fullWidth>
            Join Event
          </Button>
        </form>
        </div>
      </main>

      <PermissionSheet
        open={scanSheetOpen}
        onClose={() => setScanSheetOpen(false)}
        title="Camera access for QR scan"
        explanation="Allow camera access to scan event posters quickly. You can also enter the printed event code manually instead."
        icon={<Camera className="w-5 h-5" />}
        allowLabel="Allow Camera (Demo Scan)"
        fallbackLabel="Enter code manually"
        onAllow={() => {
          updateSettings({ cameraPermission: 'granted' });
          setScanSheetOpen(false);
          toast('Scanned SOL-2026 (demo)', 'success');
          pushOverlay({ type: 'confirm-event', eventId: 'evt-solstice' });
        }}
        onFallback={() => {
          updateSettings({ cameraPermission: 'denied' });
          setScanSheetOpen(false);
        }}
      />
    </div>
  );
};

/* ── Confirm Event Screen ─────────────────────────────────────────── */
export const ConfirmEventScreen: React.FC<{ eventId: string }> = ({ eventId }) => {
  const { popOverlay, clearOverlays, joinEvent, setActiveTab } = useApp();
  const ev = EVENTS.find((e) => e.id === eventId) ?? EVENTS[0];

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Confirm Event" onBack={popOverlay} />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6">
        <div className="oc-container-form space-y-4">
        <div
          className="overflow-hidden pb-4"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <img src={ev.image} alt={ev.title} className="w-full h-48 rounded-[8px] object-cover" />
          <div className="pt-4 space-y-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--success-ink)' }} />
              <span className="text-[12px] font-bold uppercase tracking-wide" style={{ color: 'var(--success-ink)' }}>
                Event code verified
              </span>
            </div>
            <h2 className="text-[22px] font-extrabold">{ev.title}</h2>
            <p className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>
              {ev.venue}, {ev.city}
            </p>
            <p className="text-[14px] font-semibold" style={{ color: 'var(--text)' }}>
              {ev.dateLabel} · Doors {ev.startTime}
            </p>
          </div>
        </div>

        <div className="space-y-2.5 pt-2">
          <Button
            fullWidth
            onClick={() => {
              joinEvent(ev.id);
              clearOverlays();
              setActiveTab('home');
            }}
          >
            Join {ev.title}
          </Button>
          <Button fullWidth variant="outline" onClick={popOverlay}>
            Cancel
          </Button>
        </div>
        </div>
      </main>
    </div>
  );
};
