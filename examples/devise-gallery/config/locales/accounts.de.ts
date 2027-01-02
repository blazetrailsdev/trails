export const de = {
  attributes: {
    email: "E-Mail",
    password: "Passwort",
    passwordConfirmation: "Passwortbestätigung",
    currentPassword: "Bisheriges Passwort",
    rememberMe: "Angemeldet bleiben",
    reset_password_token: "Token zum Zurücksetzen des Passworts",
    unlock_token: "Entsperrungs-Token",
  },
  activerecord: {
    models: {
      member: { one: "Mitglied", other: "Mitglieder" },
      teammate: { one: "Teammitglied", other: "Teammitglieder" },
      admin: { one: "Administrator", other: "Administratoren" },
      everything: { one: "Konto mit allem", other: "Konten mit allem" },
      passkey_user: { one: "Passkey-Benutzer", other: "Passkey-Benutzer" },
      two_factor_user: { one: "Zwei-Faktor-Benutzer", other: "Zwei-Faktor-Benutzer" },
    },
  },
  devise: {
    registrations: {
      member: { signed_up: "Willkommen! Ein Anmeldelink wurde an Ihre E-Mail-Adresse gesendet." },
    },
    failure: {
      everything: {
        second_factor_required:
          "Melden Sie sich mit Passwort und zweitem Faktor an: Dieser Weg fragt nicht danach.",
      },
      teammate: {
        already_authenticated:
          "Sie sind bereits als Teammitglied angemeldet, und ein Browser hält immer nur ein Teammitglied angemeldet. Wenn Sie dem Link in einer Einladung gefolgt sind, melden Sie sich weiter unten ab und folgen Sie ihm erneut.",
      },
      two_factor_user: {
        invalid: "E-Mail, Passwort oder Code ist ungültig.",
        not_found_in_database: "E-Mail, Passwort oder Code ist ungültig.",
      },
    },
    omniauth_callbacks: {
      no_email: "Sie haben keine E-Mail-Adresse angegeben",
      already_linked: "%{email} meldet sich bereits bei einem anderen Konto an",
      now_linked: "%{email} ist jetzt mit diesem Konto verknüpft.",
      no_id: "der Anbieter keine ID gesendet hat",
      email_taken:
        "es schon ein Konto mit dieser E-Mail-Adresse gibt. Melden Sie sich zuerst dort an und verknüpfen Sie den Zugang dann auf der Seite des Kontos",
    },
  },
  admins: {
    "paranoid-verification-code": {
      show: {
        attempts:
          "Falsche Codes bisher: %{wrong}. Versuch %{last} wird nicht geprüft: Er ersetzt den Code durch einen neuen, und die Zählung beginnt von vorn.",
        show_code: "Code anzeigen",
        show_code_note: "Zeigt den Code, der jetzt gilt. Nach einem Austausch ist das ein neuer.",
      },
    },
    unlocks: {
      new: {
        answer: "Die Antwort auf Ihre Sicherheitsfrage",
        captcha: "Was ist %{sum}?",
        captcha_note:
          "Die Summe steht für ein Captcha, und ein Programm kann sie lösen. Eine echte Anwendung braucht ein stärkeres.",
      },
    },
  },
  members: { sessions: { new: { email_link: "Link per E-Mail senden" } } },
  teammates: {
    invitations: {
      edit: {
        not_joining:
          "Sie möchten nicht beitreten? Sie können ablehnen. Das entfernt die Einladung und Ihre E-Mail-Adresse.",
        decline: "Einladung ablehnen",
      },
    },
  },
  "passkey-users": {
    passkeys: {
      new: {
        add: "Passkey hinzufügen",
        name: "Bezeichnung",
        name_hint: "Etwas, das Sie wiedererkennen, etwa das Gerät, auf dem er gespeichert ist.",
      },
    },
    sessions: {
      new: { with_passkey: "Mit einem Passkey anmelden", or_password: "Oder mit Ihrem Passwort:" },
    },
    "second-factor-webauthn-credentials": {
      new: {
        add: "Sicherheitsschlüssel hinzufügen",
        name_hint: "Etwas, das Sie wiedererkennen, etwa der Ort, an dem Sie ihn aufbewahren.",
      },
    },
    "two-factor-authentications": {
      new: {
        heading: "Sicherheitsschlüssel verwenden",
        hint: "Ihr Passwort stimmt. Verwenden Sie jetzt den Sicherheitsschlüssel oder den Passkey, den Sie diesem Konto hinzugefügt haben.",
        use: "Schlüssel verwenden",
      },
    },
    shared: {
      "prompt-messages": {
        cancelled:
          "Es ist nichts passiert: Die Abfrage des Browsers wurde abgebrochen oder ist abgelaufen. Sie können es erneut versuchen.",
        exists: "Dieses Gerät oder dieser Schlüssel gehört bereits zu diesem Konto.",
        failed: "Das hat nicht funktioniert. Laden Sie die Seite neu und versuchen Sie es erneut.",
        insecure:
          "Passkeys und Sicherheitsschlüssel funktionieren unter dieser Adresse nicht. Sie brauchen HTTPS und einen Domainnamen oder localhost.",
        unsupported: "Dieser Browser unterstützt weder Passkeys noch Sicherheitsschlüssel.",
      },
    },
  },
  "two-factor-users": {
    sessions: {
      new: {
        code: "Code, falls die Zwei-Faktor-Anmeldung aktiv ist",
        code_hint: "Aus Ihrer Authentifizierungs-App oder ein Backup-Code.",
      },
    },
  },
};
