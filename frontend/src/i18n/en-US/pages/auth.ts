/**
 * Auth page copy: login / forgot password / reset password + the brand panel.
 *
 * ── 2026-12 i18n migration ──
 * Before this, roughly 100 user-visible strings across these three pages were
 * hard-coded Chinese from three sources: the RHINE_*_CONFIG `messages` objects,
 * `socialLogin[*].label` + `passwordStrength.levels`, and literals written
 * straight into JSX (skip links, aria-labels, validation errors, Caps Lock hint).
 * Under en-US / de-DE the whole page was Chinese — including mobile, where the
 * brand panel is not rendered at all.
 *
 * Layout:
 *   auth.brand.*    left-hand brand panel (desktop only, ≥1024px)
 *   auth.common.*   shared by all three pages
 *   auth.strength.* password strength labels (5 steps)
 *   auth.login.*  auth.forgot.*  auth.reset.*  page-specific copy
 *
 * Parameterised keys use i18next {{var}} interpolation.
 */
export default {
  auth: {
    brand: {
      ariaLabel: 'Brand introduction',
      tagline: 'Decoding life molecules · Empowering scientific innovation',
      headline:
        'Integrating molecular biology, artificial intelligence and functional food science to build an end-to-end R&D platform from genes to formulas',
      pillars: {
        genomics: {
          title: 'Genomics',
          subtitle: 'Sequencing',
          description:
            'High-throughput sequencing and bioinformatics analysis decode the molecular mechanisms of functional ingredients',
        },
        proteomics: {
          title: 'Proteomics',
          subtitle: 'Peptide Design',
          description:
            'Active-peptide structure prediction and molecular dynamics simulation for precise functional formula design',
        },
        ai: {
          title: 'Artificial Intelligence',
          subtitle: 'Multi-Objective',
          description:
            'Deep-learning-driven molecular generation and multi-objective optimization accelerate scientific discovery',
        },
      },
    },

    common: {
      brandName: 'Rhine Molecular',
      securityNote: 'Encrypted in transit · Isolated data protection',
      privacyPolicy: 'Privacy Policy',
      termsOfService: 'Terms of Service',
      showPassword: 'Show password',
      hidePassword: 'Hide password',
      showConfirmPassword: 'Show confirmation password',
      hideConfirmPassword: 'Hide confirmation password',
    },

    strength: {
      levels: ['Very weak', 'Weak', 'Medium', 'Strong', 'Very strong'],
    },

    login: {
      skipLink: 'Skip to the sign-in form',
      mainAriaLabel: 'Rhine Molecular sign-in page',
      formAriaLabel: 'Sign-in form',

      welcome: 'Welcome back',
      prompt: 'Sign in to your Rhine Molecular account',
      usernameLabel: 'Username',
      passwordLabel: 'Password',
      usernamePlaceholder: 'Enter your username',
      passwordPlaceholder: 'Enter your password',
      loginButton: 'Sign in',
      loggingIn: 'Verifying...',
      loginSuccess: 'Authenticated, signing you in...',

      errorAuth: 'Incorrect username or password',
      errorRateLimit: 'Too many attempts. Please try again later.',
      errorNetwork: 'Network error. Please check your connection.',

      rememberMe: 'Keep me signed in',
      rememberAriaOn: 'Stop keeping me signed in',
      rememberAriaOff: 'Keep me signed in',
      forgotPassword: 'Forgot password?',
      orContinueWith: 'Or continue with',

      retryIn: 'Try again in {{seconds}}s',
      retrySuffix: '({{seconds}}s)',
      retryAria: 'Try again in {{seconds}} seconds',

      errorUsernameEmpty: 'Enter your username',
      errorUsernameShort: 'Username must be at least 3 characters',
      errorPasswordEmpty: 'Enter your password',
      errorPasswordShort: 'Password must be at least 6 characters',
      capsLock: 'Caps Lock is on, which may cause an incorrect password',

      twoFactorTitle: 'Two-factor verification',
      twoFactorTitleWithUser: 'Two-factor verification for {{username}}',
      twoFactorPlaceholder: '6-digit code',
      twoFactorEmpty: 'Enter the 6-digit code',
      twoFactorSuccess: 'Verified, signing you in...',
      twoFactorInvalid: 'Invalid 2FA code. Please try again.',
      backToPassword: 'Back to password entry',

      social: {
        wechat: 'Sign in with WeChat',
        qq: 'Sign in with QQ',
        github: 'GitHub',
        wechatLoading: 'Signing in with WeChat, please wait',
        qqLoading: 'Signing in with QQ, please wait',
        githubLoading: 'Signing in with GitHub, please wait',
      },
    },

    forgot: {
      skipLink: 'Skip to the password recovery form',
      mainAriaLabel: 'Rhine Molecular password recovery page',
      formAriaLabel: 'Password recovery form',

      title: 'Forgot password',
      subtitle: "Enter your registered email address and we'll send you a reset link",
      emailLabel: 'Email address',
      emailPlaceholder: 'Enter your email address',
      submitButton: 'Send reset link',
      sending: 'Sending...',

      successTitle: 'Password reset email sent',
      successBody:
        'Check your inbox and click the link in the email to reset your password (valid for 24 hours)',
      resend: 'Resend',
      resendIn: 'Resend in {{seconds}}s',

      errorEmpty: 'Enter your email address',
      errorInvalid: 'Enter a valid email address',
      errorSend: 'Sending failed. Check the email address and try again.',
      backToLogin: 'Back to sign in',
    },

    reset: {
      skipLink: 'Skip to the password reset form',
      mainAriaLabel: 'Rhine Molecular password reset page',
      formAriaLabel: 'Password reset form',

      title: 'Set a new password',
      subtitle: 'Choose a new password for your account',
      passwordLabel: 'New password',
      passwordPlaceholder: 'Enter a new password',
      confirmLabel: 'Confirm new password',
      confirmPlaceholder: 'Re-enter the new password',
      submitButton: 'Reset password',
      submitting: 'Submitting...',

      successTitle: 'Password reset',
      successBody: 'Your new password is active. Sign in with it now.',
      goLogin: 'Sign in',

      invalidTokenTitle: 'This reset link is invalid or has expired',
      invalidTokenBody:
        'The link may already have been used or be older than 24 hours. Request a new one.',
      reapply: 'Request a new link',
      backToLogin: 'Back to sign in',

      errorEmptyPw: 'Enter a new password',
      errorShortPw: 'Password must be at least 8 characters',
      errorComplexPw: 'Password must contain upper-case letters, lower-case letters and digits',
      errorEmptyConfirm: 'Re-enter the new password',
      errorMismatch: 'The passwords do not match',
      errorInvalidToken: 'This reset link is invalid or has expired. Request a new one.',
      errorUserNotFound: 'User not found. Request a new link.',
      errorConcurrent: 'This reset token is currently in use. Please try again later.',
      errorNetwork: 'Network error. Please check your connection.',
    },
  },
}
