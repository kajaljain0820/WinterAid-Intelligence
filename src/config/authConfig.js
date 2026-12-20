// AWS Amplify Auth v6 configuration for the existing WinterAid Cognito User Pool.
// Public SPA app client — no client secret is used or exposed in the bundle.

import { Amplify } from 'aws-amplify';

export const COGNITO_CONFIG = {
  region: import.meta.env.VITE_COGNITO_REGION || 'ap-south-1',
  userPoolId:
    import.meta.env.VITE_COGNITO_USER_POOL_ID || 'ap-south-1_ovaQeBzQ6',
  userPoolClientId:
    import.meta.env.VITE_COGNITO_CLIENT_ID || 'qgoffoivstot8esistkjdvuv',
};

let configured = false;

export function configureAuth() {
  if (configured) return;
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: COGNITO_CONFIG.userPoolId,
        userPoolClientId: COGNITO_CONFIG.userPoolClientId,
        loginWith: {
          email: true,
        },
        signUpVerificationMethod: 'code',
      },
    },
  });
  configured = true;
}
