import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  confirmSignUp,
  fetchAuthSession,
  fetchUserAttributes,
  getCurrentUser,
  resendSignUpCode,
  signIn,
  signOut,
  signUp,
} from 'aws-amplify/auth';
import { setAuthHandlers } from '../services/api';

const AuthContext = createContext(null);

function friendlyAuthError(error, fallback) {
  const code = error?.name ?? '';
  switch (code) {
    case 'NotAuthorizedException':
    case 'UserNotFoundException':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'UserNotConfirmedException':
      return 'Please verify your email address before signing in.';
    case 'UsernameExistsException':
      return 'An account with this email already exists. Try signing in instead.';
    case 'InvalidPasswordException':
      return 'Password does not meet the required policy (use uppercase, lowercase, numbers, and symbols).';
    case 'CodeMismatchException':
      return 'That verification code is incorrect. Please check your email and try again.';
    case 'ExpiredCodeException':
      return 'That verification code has expired. Request a new code and try again.';
    case 'LimitExceededException':
    case 'TooManyRequestsException':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return error?.message || fallback;
  }
}

async function loadAuthenticatedProfile() {
  const [currentUser, session] = await Promise.all([
    getCurrentUser(),
    fetchAuthSession(),
  ]);
  const idToken = session.tokens?.idToken;
  if (!idToken) {
    throw new Error('No active session token available');
  }

  let attributes = {};
  try {
    attributes = await fetchUserAttributes();
  } catch {
    // Fall back to claims embedded in the verified ID token.
  }

  const sub =
    idToken.payload?.sub ?? attributes.sub ?? currentUser.userId ?? null;
  if (!sub) {
    throw new Error('Authenticated user identity (sub) is missing');
  }

  return {
    sub,
    email: attributes.email ?? idToken.payload?.email ?? '',
    name:
      attributes.name ??
      idToken.payload?.name ??
      attributes.preferred_username ??
      '',
  };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionMessage, setSessionMessage] = useState(null);

  const handleUnauthorized = useCallback(async () => {
    try {
      await signOut();
    } catch {
      // Ignore sign-out errors when the session is already invalid/expired.
    }
    setUser(null);
    setSessionMessage('Your session has expired. Please sign in again.');
  }, []);

  const getIdToken = useCallback(async () => {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens?.idToken?.toString() ?? null;
      if (!token) {
        return null;
      }
      return token;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    setAuthHandlers({
      getToken: getIdToken,
      onUnauthorized: handleUnauthorized,
    });
    return () => setAuthHandlers({ getToken: null, onUnauthorized: null });
  }, [getIdToken, handleUnauthorized]);

  useEffect(() => {
    let active = true;

    async function restoreSession() {
      try {
        const profile = await loadAuthenticatedProfile();
        if (!active) return;
        setUser(profile);
        setSessionMessage(null);
      } catch {
        if (!active) return;
        setUser(null);
      } finally {
        if (active) setIsLoading(false);
      }
    }

    restoreSession();

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email, password) => {
    setSessionMessage(null);
    try {
      const result = await signIn({
        username: email.trim().toLowerCase(),
        password,
      });

      if (result.nextStep?.signInStep === 'CONFIRM_SIGN_UP') {
        return {
          ok: false,
          needsConfirmation: true,
          email: email.trim().toLowerCase(),
          error: 'Please verify your email address before signing in.',
        };
      }

      if (!result.isSignedIn) {
        return {
          ok: false,
          error: 'Additional sign-in verification is required.',
        };
      }

      const profile = await loadAuthenticatedProfile();
      setUser(profile);
      return { ok: true };
    } catch (error) {
      if (error?.name === 'UserNotConfirmedException') {
        return {
          ok: false,
          needsConfirmation: true,
          email: email.trim().toLowerCase(),
          error: friendlyAuthError(error, 'Unable to sign in.'),
        };
      }
      return {
        ok: false,
        error: friendlyAuthError(error, 'Unable to sign in. Please try again.'),
      };
    }
  }, []);

  const signup = useCallback(async ({ name, email, password }) => {
    setSessionMessage(null);
    const normalizedEmail = email.trim().toLowerCase();
    const userAttributes = { email: normalizedEmail };
    if (name?.trim()) {
      userAttributes.name = name.trim();
    }

    try {
      const result = await signUp({
        username: normalizedEmail,
        password,
        options: {
          userAttributes,
        },
      });

      return {
        ok: true,
        needsConfirmation: !result.isSignUpComplete,
        email: normalizedEmail,
      };
    } catch (error) {
      return {
        ok: false,
        error: friendlyAuthError(error, 'Unable to create account.'),
      };
    }
  }, []);

  const confirmEmail = useCallback(async (email, code) => {
    try {
      await confirmSignUp({
        username: email.trim().toLowerCase(),
        confirmationCode: code.trim(),
      });
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: friendlyAuthError(error, 'Unable to verify email code.'),
      };
    }
  }, []);

  const resendCode = useCallback(async (email) => {
    try {
      await resendSignUpCode({
        username: email.trim().toLowerCase(),
      });
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: friendlyAuthError(error, 'Unable to resend verification code.'),
      };
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await signOut();
    } finally {
      setUser(null);
      setSessionMessage(null);
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user?.sub),
      isLoading,
      sessionMessage,
      clearSessionMessage: () => setSessionMessage(null),
      login,
      signup,
      confirmEmail,
      resendCode,
      logout,
      getIdToken,
    }),
    [
      user,
      isLoading,
      sessionMessage,
      login,
      signup,
      confirmEmail,
      resendCode,
      logout,
      getIdToken,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
