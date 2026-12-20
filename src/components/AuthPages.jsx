import { useState } from 'react';
import Icon from './Icons';
import { useAuth } from '../context/AuthContext';

function AuthShell({ title, subtitle, children }) {
  return (
    <div className="wa-auth">
      <aside className="wa-auth__brand-panel">
        <div className="wa-sidebar__brand">
          <span className="wa-sidebar__logo" aria-hidden="true">
            <Icon name="box" size={20} />
          </span>
          <span className="wa-sidebar__brand-text">
            WinterAid <strong>Intelligence</strong>
          </span>
        </div>

        <div className="wa-auth__pitch">
          <h2 className="wa-auth__pitch-title">
            Coordinated Winter Relief Operations
          </h2>
          <p className="wa-auth__pitch-text">
            Sign in with your verified volunteer account to view live shelter
            allocations, claim committed delivery bundles, and keep distribution
            records accurate.
          </p>
        </div>

        <p className="wa-auth__brand-foot">
          Secured with Amazon Cognito User Pools
        </p>
      </aside>

      <main className="wa-auth__main">
        <div className="wa-panel wa-auth__card">
          <header className="wa-auth__header">
            <h1 className="wa-auth__title">{title}</h1>
            <p className="wa-panel__subtitle">{subtitle}</p>
          </header>
          {children}
        </div>
      </main>
    </div>
  );
}

function VerifyEmailView({ email, onVerified, onBackToLogin }) {
  const { confirmEmail, resendCode } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(
    `We sent a verification code to ${email}. Enter it below to activate your account.`,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!code.trim()) {
      setError('Please enter the verification code from your email.');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    const result = await confirmEmail(email, code);
    setIsSubmitting(false);

    if (result.ok) {
      onVerified(email);
    } else {
      setError(result.error);
    }
  };

  const handleResend = async () => {
    setIsResending(true);
    setError(null);
    const result = await resendCode(email);
    setIsResending(false);
    if (result.ok) {
      setNotice(`A new verification code has been sent to ${email}.`);
    } else {
      setError(result.error);
    }
  };

  return (
    <AuthShell
      title="Verify Your Email"
      subtitle="Confirm your volunteer account to finish signing up"
    >
      {notice && (
        <p className="wa-status wa-status--live wa-auth__status" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="wa-status wa-status--fallback wa-auth__status" role="alert">
          {error}
        </p>
      )}

      <form className="wa-form wa-auth__form" onSubmit={handleSubmit} noValidate>
        <label className="wa-form__field">
          <span className="wa-form__label">Verification code</span>
          <input
            className="wa-form__input wa-mono"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="123456"
            required
          />
        </label>

        <div className="wa-auth__actions">
          <button className="wa-btn wa-auth__submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Verifying…' : 'Verify Email'}
          </button>
          <button
            className="wa-btn wa-btn--secondary"
            type="button"
            onClick={handleResend}
            disabled={isResending}
          >
            {isResending ? 'Sending…' : 'Resend Code'}
          </button>
        </div>
      </form>

      <p className="wa-auth__switch">
        Already verified?{' '}
        <button className="wa-auth__link" type="button" onClick={onBackToLogin}>
          Back to sign in
        </button>
      </p>
    </AuthShell>
  );
}

export function LoginPage({ onSwitchToSignup, initialEmail = '', notice = null }) {
  const { login, sessionMessage, clearSessionMessage } = useAuth();
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (pendingVerificationEmail) {
    return (
      <VerifyEmailView
        email={pendingVerificationEmail}
        onVerified={(verifiedEmail) => {
          setPendingVerificationEmail(null);
          setEmail(verifiedEmail);
          setError(null);
        }}
        onBackToLogin={() => setPendingVerificationEmail(null)}
      />
    );
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Please enter both your email address and password.');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    clearSessionMessage();
    const result = await login(email, password);
    setIsSubmitting(false);

    if (!result.ok) {
      if (result.needsConfirmation) {
        setPendingVerificationEmail(result.email);
      } else {
        setError(result.error);
      }
    }
  };

  const bannerMessage = sessionMessage || notice;

  return (
    <AuthShell
      title="Volunteer Sign In"
      subtitle="Access the WinterAid Intelligence operations dashboard"
    >
      {bannerMessage && !error && (
        <p className="wa-status wa-status--live wa-auth__status" role="status">
          {bannerMessage}
        </p>
      )}
      {error && (
        <p className="wa-status wa-status--fallback wa-auth__status" role="alert">
          {error}
        </p>
      )}

      <form className="wa-form wa-auth__form" onSubmit={handleSubmit} noValidate>
        <label className="wa-form__field">
          <span className="wa-form__label">Email address</span>
          <input
            className="wa-form__input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="volunteer@example.org"
            required
          />
        </label>

        <label className="wa-form__field">
          <span className="wa-form__label">Password</span>
          <input
            className="wa-form__input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter your password"
            required
          />
        </label>

        <div className="wa-auth__actions">
          <button className="wa-btn wa-auth__submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Signing in…' : 'Sign In'}
          </button>
        </div>
      </form>

      <p className="wa-auth__switch">
        New volunteer?{' '}
        <button className="wa-auth__link" type="button" onClick={onSwitchToSignup}>
          Create an account
        </button>
      </p>
    </AuthShell>
  );
}

export function SignupPage({ onSwitchToLogin }) {
  const { signup } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState(null);
  const [pendingEmail, setPendingEmail] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (pendingEmail) {
    return (
      <VerifyEmailView
        email={pendingEmail}
        onVerified={(verifiedEmail) =>
          onSwitchToLogin(
            verifiedEmail,
            'Email verified! You can now sign in with your account.',
          )
        }
        onBackToLogin={() => onSwitchToLogin(pendingEmail, null)}
      />
    );
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Email address and password are required.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    const result = await signup({ name, email, password });
    setIsSubmitting(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    if (result.needsConfirmation) {
      setPendingEmail(result.email);
    } else {
      onSwitchToLogin(
        result.email,
        'Account created! You can now sign in.',
      );
    }
  };

  return (
    <AuthShell
      title="Create Volunteer Account"
      subtitle="Register to claim and manage WinterAid delivery pickups"
    >
      {error && (
        <p className="wa-status wa-status--fallback wa-auth__status" role="alert">
          {error}
        </p>
      )}

      <form className="wa-form wa-auth__form" onSubmit={handleSubmit} noValidate>
        <label className="wa-form__field">
          <span className="wa-form__label">Full name (optional)</span>
          <input
            className="wa-form__input"
            type="text"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Alex Rivera"
          />
        </label>

        <label className="wa-form__field">
          <span className="wa-form__label">Email address</span>
          <input
            className="wa-form__input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="volunteer@example.org"
            required
          />
        </label>

        <label className="wa-form__field">
          <span className="wa-form__label">Password</span>
          <input
            className="wa-form__input"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 8 characters"
            required
          />
        </label>

        <label className="wa-form__field">
          <span className="wa-form__label">Confirm password</span>
          <input
            className="wa-form__input"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            placeholder="Re-enter your password"
            required
          />
        </label>

        <div className="wa-auth__actions">
          <button className="wa-btn wa-auth__submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Creating account…' : 'Create Account'}
          </button>
        </div>
      </form>

      <p className="wa-auth__switch">
        Already have an account?{' '}
        <button
          className="wa-auth__link"
          type="button"
          onClick={() => onSwitchToLogin(email, null)}
        >
          Sign in
        </button>
      </p>
    </AuthShell>
  );
}
