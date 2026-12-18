/**
 * Texte der Authentifizierungsseiten: Anmeldung / Passwort vergessen /
 * Passwort zurücksetzen + Markenpanel.
 *
 * ── i18n-Migration 2026-12 ──
 * Zuvor waren rund 100 sichtbare Zeichenketten auf diesen drei Seiten fest
 * chinesisch hinterlegt — aus den RHINE_*_CONFIG-`messages`-Objekten,
 * `socialLogin[*].label` + `passwordStrength.levels` und direkt im JSX
 * stehenden Literalen (Sprunglinks, aria-labels, Validierungsfehler,
 * Feststelltasten-Hinweis). Unter de-DE war die gesamte Seite chinesisch,
 * auch mobil, wo das Markenpanel gar nicht gerendert wird.
 *
 * Struktur:
 *   auth.brand.*    linkes Markenpanel (nur Desktop ≥1024px)
 *   auth.common.*   von allen drei Seiten genutzt
 *   auth.strength.* Passwortstärke (5 Stufen)
 *   auth.login.*  auth.forgot.*  auth.reset.*  seitenspezifisch
 *
 * Parametrisierte Schlüssel nutzen die i18next-{{var}}-Interpolation.
 */
export default {
  auth: {
    brand: {
      ariaLabel: 'Markenvorstellung',
      tagline: 'Lebensmoleküle entschlüsseln · Wissenschaftliche Innovation ermöglichen',
      headline:
        'Molekularbiologie, künstliche Intelligenz und Lebensmittelwissenschaft vereint – eine durchgängige F&E-Plattform vom Gen zur Rezeptur',
      pillars: {
        genomics: {
          title: 'Genomik',
          subtitle: 'Sequenzierung',
          description:
            'Hochdurchsatzsequenzierung und bioinformatische Analyse entschlüsseln die molekularen Mechanismen funktioneller Inhaltsstoffe',
        },
        proteomics: {
          title: 'Proteomik',
          subtitle: 'Peptiddesign',
          description:
            'Strukturvorhersage bioaktiver Peptide und Molekulardynamik-Simulationen ermöglichen die präzise Gestaltung funktioneller Rezepturen',
        },
        ai: {
          title: 'Künstliche Intelligenz',
          subtitle: 'Mehrzieloptimierung',
          description:
            'Tiefenlernen-getriebene Molekülgenerierung und Mehrzieloptimierung beschleunigen die wissenschaftliche Entdeckung',
        },
      },
    },

    common: {
      brandName: 'Rhine Molecular',
      securityNote: 'Verschlüsselte Übertragung · Datenisolation',
      privacyPolicy: 'Datenschutzerklärung',
      termsOfService: 'Nutzungsbedingungen',
      showPassword: 'Passwort anzeigen',
      hidePassword: 'Passwort verbergen',
      showConfirmPassword: 'Bestätigungspasswort anzeigen',
      hideConfirmPassword: 'Bestätigungspasswort verbergen',
    },

    strength: {
      levels: ['Sehr schwach', 'Schwach', 'Mittel', 'Stark', 'Sehr stark'],
    },

    login: {
      skipLink: 'Zum Anmeldeformular springen',
      mainAriaLabel: 'Anmeldeseite von Rhine Molecular',
      formAriaLabel: 'Anmeldeformular',

      welcome: 'Willkommen zurück',
      prompt: 'Melden Sie sich bei Ihrem Rhine-Molecular-Konto an',
      usernameLabel: 'Benutzername',
      passwordLabel: 'Passwort',
      usernamePlaceholder: 'Benutzernamen eingeben',
      passwordPlaceholder: 'Passwort eingeben',
      loginButton: 'Anmelden',
      loggingIn: 'Wird geprüft...',
      loginSuccess: 'Authentifiziert, Sie werden angemeldet...',

      errorAuth: 'Benutzername oder Passwort ist falsch',
      errorRateLimit: 'Zu viele Versuche. Bitte später erneut versuchen.',
      errorNetwork: 'Netzwerkfehler. Bitte prüfen Sie Ihre Verbindung.',

      rememberMe: 'Angemeldet bleiben',
      rememberAriaOn: 'Nicht mehr angemeldet bleiben',
      rememberAriaOff: 'Angemeldet bleiben',
      forgotPassword: 'Passwort vergessen?',
      orContinueWith: 'Oder anmelden mit',

      retryIn: 'Erneut versuchen in {{seconds}}s',
      retrySuffix: '({{seconds}}s)',
      retryAria: 'Erneut versuchen in {{seconds}} Sekunden',

      errorUsernameEmpty: 'Geben Sie Ihren Benutzernamen ein',
      errorUsernameShort: 'Der Benutzername muss mindestens 3 Zeichen lang sein',
      errorPasswordEmpty: 'Geben Sie Ihr Passwort ein',
      errorPasswordShort: 'Das Passwort muss mindestens 6 Zeichen lang sein',
      capsLock: 'Feststelltaste ist aktiv – das kann zu einer falschen Passworteingabe führen',

      twoFactorTitle: 'Zwei-Faktor-Bestätigung',
      twoFactorTitleWithUser: 'Zwei-Faktor-Bestätigung für {{username}}',
      twoFactorPlaceholder: '6-stelliger Code',
      twoFactorEmpty: 'Geben Sie den 6-stelligen Code ein',
      twoFactorSuccess: 'Bestätigt, Sie werden angemeldet...',
      twoFactorInvalid: 'Ungültiger 2FA-Code. Bitte erneut eingeben.',
      backToPassword: 'Zurück zur Passworteingabe',

      social: {
        wechat: 'Mit WeChat anmelden',
        qq: 'Mit QQ anmelden',
        github: 'GitHub',
        wechatLoading: 'Anmeldung mit WeChat läuft, bitte warten',
        qqLoading: 'Anmeldung mit QQ läuft, bitte warten',
        githubLoading: 'Anmeldung mit GitHub läuft, bitte warten',
      },
    },

    forgot: {
      skipLink: 'Zum Formular für die Passwortwiederherstellung springen',
      mainAriaLabel: 'Seite zur Passwortwiederherstellung von Rhine Molecular',
      formAriaLabel: 'Formular zur Passwortwiederherstellung',

      title: 'Passwort vergessen',
      subtitle: 'Geben Sie Ihre registrierte E-Mail-Adresse ein – wir senden einen Reset-Link',
      emailLabel: 'E-Mail-Adresse',
      emailPlaceholder: 'Geben Sie Ihre E-Mail-Adresse ein',
      submitButton: 'Link zum Zurücksetzen senden',
      sending: 'Wird gesendet...',

      successTitle: 'E-Mail zum Zurücksetzen wurde gesendet',
      successBody:
        'Prüfen Sie Ihr Postfach und klicken Sie auf den Link in der E-Mail, um Ihr Passwort zurückzusetzen (24 Stunden gültig)',
      resend: 'Erneut senden',
      resendIn: 'Erneut senden in {{seconds}}s',

      errorEmpty: 'Geben Sie Ihre E-Mail-Adresse ein',
      errorInvalid: 'Geben Sie eine gültige E-Mail-Adresse ein',
      errorSend:
        'Senden fehlgeschlagen. Prüfen Sie die E-Mail-Adresse und versuchen Sie es erneut.',
      backToLogin: 'Zurück zur Anmeldung',
    },

    reset: {
      skipLink: 'Zum Formular zum Zurücksetzen des Passworts springen',
      mainAriaLabel: 'Seite zum Zurücksetzen des Passworts von Rhine Molecular',
      formAriaLabel: 'Formular zum Zurücksetzen des Passworts',

      title: 'Neues Passwort festlegen',
      subtitle: 'Wählen Sie ein neues Passwort für Ihr Konto',
      passwordLabel: 'Neues Passwort',
      passwordPlaceholder: 'Neues Passwort eingeben',
      confirmLabel: 'Neues Passwort bestätigen',
      confirmPlaceholder: 'Neues Passwort erneut eingeben',
      submitButton: 'Passwort zurücksetzen',
      submitting: 'Wird gesendet...',

      successTitle: 'Passwort zurückgesetzt',
      successBody: 'Ihr neues Passwort ist aktiv. Melden Sie sich jetzt damit an.',
      goLogin: 'Anmelden',

      invalidTokenTitle: 'Dieser Link ist ungültig oder abgelaufen',
      invalidTokenBody:
        'Der Link wurde möglicherweise bereits verwendet oder ist älter als 24 Stunden. Fordern Sie einen neuen an.',
      reapply: 'Neuen Link anfordern',
      backToLogin: 'Zurück zur Anmeldung',

      errorEmptyPw: 'Geben Sie ein neues Passwort ein',
      errorShortPw: 'Das Passwort muss mindestens 8 Zeichen lang sein',
      errorComplexPw: 'Das Passwort muss Großbuchstaben, Kleinbuchstaben und Ziffern enthalten',
      errorEmptyConfirm: 'Geben Sie das neue Passwort erneut ein',
      errorMismatch: 'Die Passwörter stimmen nicht überein',
      errorInvalidToken: 'Dieser Link ist ungültig oder abgelaufen. Fordern Sie einen neuen an.',
      errorUserNotFound: 'Benutzer nicht gefunden. Fordern Sie einen neuen Link an.',
      errorConcurrent: 'Dieses Reset-Token wird gerade verwendet. Bitte später erneut versuchen.',
      errorNetwork: 'Netzwerkfehler. Bitte prüfen Sie Ihre Verbindung.',
    },
  },
}
