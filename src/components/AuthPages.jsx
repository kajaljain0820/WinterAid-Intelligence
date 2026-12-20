import { useState } from 'react';
import Icon from './Icons';
import { useAuth } from '../context/AuthContext';

function EyeIcon({ visible }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {visible ? (
        <>
          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
          <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
          <path d="m1 1 22 22" />
          <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
        </>
      ) : (
        <>
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  );
}

function WinterReliefVisual() {
  return (
    <div className="wa-auth-visual" aria-hidden="true">
      <svg
        className="wa-auth-visual__svg"
        viewBox="0 0 420 200"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="waPeakA" x1="0" y1="40" x2="0" y2="200" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1e4976" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#0b1f3a" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id="waPeakB" x1="0" y1="70" x2="0" y2="200" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#17b26a" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#0b1f3a" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="waRouteLine" x1="60" y1="120" x2="360" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7ee2ae" stopOpacity="0.15" />
            <stop offset="50%" stopColor="#17b26a" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#7ee2ae" stopOpacity="0.25" />
          </linearGradient>
        </defs>

        {/* Subtle horizon & mountain ridge */}
        <path d="M0 155 L78 88 L146 132 L226 62 L308 124 L372 78 L420 116 L420 200 L0 200 Z" fill="url(#waPeakA)" />
        <path d="M0 175 L102 118 L188 158 L272 98 L352 146 L420 118 L420 200 L0 200 Z" fill="url(#waPeakB)" />

        {/* Delivery route arcs from central hub to shelters */}
        <path
          d="M210 128 Q145 58 84 102"
          stroke="url(#waRouteLine)"
          strokeWidth="2"
          strokeDasharray="5 5"
        />
        <path
          d="M210 128 Q265 48 338 82"
          stroke="url(#waRouteLine)"
          strokeWidth="2"
          strokeDasharray="5 5"
        />
        <path
          d="M210 128 Q190 74 156 54"
          stroke="#7ee2ae"
          strokeOpacity="0.55"
          strokeWidth="1.6"
          strokeDasharray="4 4"
        />
        <path
          d="M210 128 Q276 112 350 142"
          stroke="#7ee2ae"
          strokeOpacity="0.45"
          strokeWidth="1.6"
          strokeDasharray="4 4"
        />

        {/* Ambient snowflakes */}
        <circle cx="52" cy="44" r="2" fill="#d9e8f5" fillOpacity="0.65" />
        <circle cx="118" cy="30" r="1.5" fill="#7ee2ae" fillOpacity="0.7" />
        <circle cx="288" cy="34" r="2" fill="#d9e8f5" fillOpacity="0.55" />
        <circle cx="378" cy="48" r="1.8" fill="#7ee2ae" fillOpacity="0.6" />
        <circle cx="242" cy="22" r="1.4" fill="#ffffff" fillOpacity="0.5" />
        <circle cx="32" cy="112" r="1.5" fill="#d9e8f5" fillOpacity="0.4" />

        {/* Shelter nodes */}
        <circle cx="84" cy="102" r="6" fill="#0f9d58" fillOpacity="0.3" />
        <circle cx="84" cy="102" r="3" fill="#7ee2ae" />
        <circle cx="156" cy="54" r="5" fill="#0f9d58" fillOpacity="0.3" />
        <circle cx="156" cy="54" r="2.8" fill="#7ee2ae" />
        <circle cx="338" cy="82" r="6" fill="#0f9d58" fillOpacity="0.3" />
        <circle cx="338" cy="82" r="3" fill="#7ee2ae" />
        <circle cx="350" cy="142" r="5" fill="#0f9d58" fillOpacity="0.28" />
        <circle cx="350" cy="142" r="2.6" fill="#7ee2ae" />

        {/* Central collection hub pulse */}
        <circle cx="210" cy="128" r="20" fill="#17b26a" fillOpacity="0.14" className="wa-auth-beacon" />
        <circle cx="210" cy="128" r="11" fill="#17b26a" fillOpacity="0.28" />
        <circle cx="210" cy="128" r="6" fill="#17b26a" stroke="#e8eef7" strokeWidth="2" />
      </svg>
    </div>
  );
}

function PasswordInput({
  id,
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  required = true,
  hasError = false,
}) {
  const [visible, setVisible] = useState(false);

  return (
    <label className="wa-form__field" htmlFor={id}>
      <span className="wa-form__label">{label}</span>
      <div className="wa-input-wrap">
        <input
          id={id}
          className="wa-form__input wa-input-wrap__field"
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          required={required}
          aria-invalid={hasError || undefined}
        />
        <button
          type="button"
          className="wa-input-wrap__toggle"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
        >
          <EyeIcon visible={visible} />
        </button>
      </div>
    </label>
  );
}

function AuthShell({ title, subtitle, activeTab, onTabChange, children }) {
  return (
    <div className="wa-auth">
      <aside className="wa-auth__brand-panel">
        <div className="wa-auth__brand-top">
          <div className="wa-sidebar__brand wa-auth__brand">
            <span className="wa-sidebar__logo wa-auth__logo" aria-hidden="true">
              <Icon name="box" size={22} />
            </span>
            <div>
              <span className="wa-sidebar__brand-text wa-auth__brand-name">
                WinterAid <strong>Intelligence</strong>
              </span>
              <span className="wa-auth__eyebrow">Winter Response Operations</span>
            </div>
          </div>
        </div>

        <div className="wa-auth__pitch">
          <h2 className="wa-auth__pitch-title">
            Turn donated warmth into verified shelter deliveries.
          </h2>
          <p className="wa-auth__pitch-text">
            Real-time inventory tracking, FairShare allocation, nearby shelter
            discovery, and conflict-free volunteer pickups — built for reliable
            winter relief coordination.
          </p>

          <WinterReliefVisual />

          <ul className="wa-auth__highlights">
            <li className="wa-auth__highlight">
              <span className="wa-auth__highlight-icon" aria-hidden="true">
                <Icon name="scale" size={16} />
              </span>
              <div>
                <strong>FairShare Allocation</strong>
                <span>Priority-weighted blanket &amp; jacket distribution</span>
              </div>
            </li>
            <li className="wa-auth__highlight">
              <span className="wa-auth__highlight-icon" aria-hidden="true">
                <Icon name="hand" size={16} />
              </span>
              <div>
                <strong>Atomic Pickup Lifecycle</strong>
                <span>Claimed → In Transit → Delivered with zero double-claims</span>
              </div>
            </li>
            <li className="wa-auth__highlight">
              <span className="wa-auth__highlight-icon" aria-hidden="true">
                <Icon name="pin" size={16} />
              </span>
              <div>
                <strong>Nearby Shelter Discovery</strong>
                <span>Distance-ranked needs across Pune &amp; PCMC</span>
              </div>
            </li>
          </ul>
        </div>

        <div className="wa-auth__brand-foot">
          <span className="wa-auth__secure-dot" aria-hidden="true" />
          Protected by Amazon Cognito User Pools
        </div>
      </aside>

      <main className="wa-auth__main">
        <div className="wa-panel wa-auth__card">
          {activeTab && onTabChange && (
            <div className="wa-auth__tabs" role="tablist" aria-label="Authentication mode">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'login'}
                className={`wa-auth__tab ${activeTab === 'login' ? 'wa-auth__tab--active' : ''}`}
                onClick={() => onTabChange('login')}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'signup'}
                className={`wa-auth__tab ${activeTab === 'signup' ? 'wa-auth__tab--active' : ''}`}
                onClick={() => onTabChange('signup')}
              >
                Create Account
              </button>
            </div>
          )}

          <header className="wa-auth__header">
            <h1 className="wa-auth__title">{title}</h1>
            <p className="wa-auth__subtitle">{subtitle}</p>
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
    `We sent a 6-digit verification code to ${email}. Enter it below to activate your volunteer account.`,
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
      subtitle="Confirm your account to join WinterAid volunteer operations"
    >
      {notice && (
        <p className="wa-auth__alert wa-auth__alert--success" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="wa-auth__alert wa-auth__alert--error" role="alert">
          {error}
        </p>
      )}

      <form className="wa-form wa-auth__form" onSubmit={handleSubmit} noValidate>
        <label className="wa-form__field" htmlFor="wa-verify-code">
          <span className="wa-form__label">Verification code</span>
          <input
            id="wa-verify-code"
            className="wa-form__input wa-mono wa-auth__code-input"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="000000"
            required
          />
        </label>

        <div className="wa-auth__actions">
          <button className="wa-btn wa-auth__submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <span className="wa-spinner" aria-hidden="true" />
                Verifying…
              </>
            ) : (
              'Verify Email'
            )}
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
  const [localNotice, setLocalNotice] = useState(notice);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (pendingVerificationEmail) {
    return (
      <VerifyEmailView
        email={pendingVerificationEmail}
        onVerified={(verifiedEmail) => {
          setPendingVerificationEmail(null);
          setEmail(verifiedEmail);
          setLocalNotice('Email verified! You can now sign in with your account.');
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
    setLocalNotice(null);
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

  const bannerMessage = sessionMessage || localNotice;

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in with your volunteer account to continue"
      activeTab="login"
      onTabChange={(tab) => {
        if (tab === 'signup') onSwitchToSignup();
      }}
    >
      {bannerMessage && !error && (
        <p className="wa-auth__alert wa-auth__alert--success" role="status">
          {bannerMessage}
        </p>
      )}
      {error && (
        <p className="wa-auth__alert wa-auth__alert--error" role="alert">
          {error}
        </p>
      )}

      <form className="wa-form wa-auth__form" onSubmit={handleSubmit} noValidate>
        <label className="wa-form__field" htmlFor="wa-login-email">
          <span className="wa-form__label">Email address</span>
          <input
            id="wa-login-email"
            className="wa-form__input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="volunteer@example.org"
            required
          />
        </label>

        <PasswordInput
          id="wa-login-password"
          label="Password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Enter your password"
          autoComplete="current-password"
          hasError={Boolean(error)}
        />

        <div className="wa-auth__actions">
          <button className="wa-btn wa-auth__submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <span className="wa-spinner" aria-hidden="true" />
                Signing in…
              </>
            ) : (
              'Sign In'
            )}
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

  const meetsLength = password.length >= 8;
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Email address and password are required.');
      return;
    }
    if (!meetsLength) {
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
      title="Create volunteer account"
      subtitle="Join WinterAid to claim and deliver winter relief bundles"
      activeTab="signup"
      onTabChange={(tab) => {
        if (tab === 'login') onSwitchToLogin(email, null);
      }}
    >
      {error && (
        <p className="wa-auth__alert wa-auth__alert--error" role="alert">
          {error}
        </p>
      )}

      <form className="wa-form wa-auth__form" onSubmit={handleSubmit} noValidate>
        <label className="wa-form__field" htmlFor="wa-signup-name">
          <span className="wa-form__label">Full name (optional)</span>
          <input
            id="wa-signup-name"
            className="wa-form__input"
            type="text"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Alex Rivera"
          />
        </label>

        <label className="wa-form__field" htmlFor="wa-signup-email">
          <span className="wa-form__label">Email address</span>
          <input
            id="wa-signup-email"
            className="wa-form__input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="volunteer@example.org"
            required
          />
        </label>

        <PasswordInput
          id="wa-signup-password"
          label="Password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="At least 8 characters"
          autoComplete="new-password"
          hasError={Boolean(error) && !meetsLength}
        />

        <PasswordInput
          id="wa-signup-confirm"
          label="Confirm password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          placeholder="Re-enter your password"
          autoComplete="new-password"
          hasError={confirmPassword.length > 0 && !passwordsMatch}
        />

        <ul className="wa-auth__checks" aria-live="polite">
          <li className={meetsLength ? 'wa-auth__check--ok' : ''}>
            {meetsLength ? '✓' : '○'} At least 8 characters
          </li>
          <li className={passwordsMatch ? 'wa-auth__check--ok' : ''}>
            {passwordsMatch ? '✓' : '○'} Passwords match
          </li>
        </ul>

        <div className="wa-auth__actions">
          <button className="wa-btn wa-auth__submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <span className="wa-spinner" aria-hidden="true" />
                Creating account…
              </>
            ) : (
              'Create Account'
            )}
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
