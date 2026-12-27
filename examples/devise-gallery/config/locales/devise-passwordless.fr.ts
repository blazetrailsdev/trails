export const fr = {
  devise: {
    passwordless: {
      not_found_in_database: "Aucun utilisateur trouvé pour cette adresse email",
      magic_link_sent:
        "Un lien de connexion a été envoyé à votre adresse email. Suivez le lien pour vous connecter à votre compte.",
      magic_link_sent_paranoid:
        "Si votre compte existe, vous allez recevoir un email avec un lien de connexion. Suivez le lien pour vous connecter à votre compte.",
    },
    failure: { magic_link_invalid: "Lien de connexion invalide ou expiré." },
    mailer: {
      "magic-link": {
        subject: "Voici votre lien magique de connexion ✨",
        greeting: "Bonjour %{recipient} !",
        instruction: "Vous pouvez vous connecter grâce au lien ci-dessous :",
        action: "Me connecter à mon compte",
        expires: "Notez que le lien expirera dans %{time}.",
      },
    },
  },
};
