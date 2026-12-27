export const de = {
  devise: {
    passwordless: {
      not_found_in_database: "Zu dieser E-Mail-Adresse wurde kein Benutzer gefunden",
      magic_link_sent:
        "Ein Anmeldelink wurde an Ihre E-Mail-Adresse gesendet. Folgen Sie dem Link, um sich bei Ihrem Konto anzumelden.",
      magic_link_sent_paranoid:
        "Falls Ihr Konto existiert, erhalten Sie eine E-Mail mit einem Anmeldelink. Folgen Sie dem Link, um sich bei Ihrem Konto anzumelden.",
    },
    failure: { magic_link_invalid: "Der Anmeldelink ist ungültig oder abgelaufen." },
    mailer: {
      "magic-link": {
        subject: "Hier ist Ihr magischer Anmeldelink ✨",
        greeting: "Hallo %{recipient}!",
        instruction: "Sie können sich über den folgenden Link anmelden:",
        action: "Bei meinem Konto anmelden",
        expires: "Gültigkeitsdauer des Links: %{time}.",
      },
    },
  },
};
