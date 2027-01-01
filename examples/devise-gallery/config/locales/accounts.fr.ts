export const fr = {
  attributes: {
    email: "Email",
    password: "Mot de passe",
    passwordConfirmation: "Confirmation du mot de passe",
    currentPassword: "Mot de passe actuel",
    rememberMe: "Se souvenir de moi ?",
    reset_password_token: "Clé de réinitialisation du mot de passe",
    unlock_token: "Clé de déverrouillage",
  },
  activerecord: {
    models: {
      member: { one: "Membre", other: "Membres" },
      teammate: { one: "Coéquipier", other: "Coéquipiers" },
      admin: { one: "Administrateur", other: "Administrateurs" },
      passkey_user: { one: "Utilisateur à clé d'accès", other: "Utilisateurs à clé d'accès" },
      two_factor_user: {
        one: "Utilisateur à deux facteurs",
        other: "Utilisateurs à deux facteurs",
      },
    },
  },
  devise: {
    registrations: {
      member: { signed_up: "Bienvenue ! Un lien de connexion a été envoyé à votre adresse email." },
    },
    failure: {
      teammate: {
        already_authenticated:
          "Vous êtes déjà connecté en tant que coéquipier, et un navigateur ne garde qu'un coéquipier connecté à la fois. Si vous avez suivi le lien d'une invitation, déconnectez-vous en haut de la page, puis suivez-le à nouveau.",
      },
      two_factor_user: {
        invalid: "Email, mot de passe ou code incorrect.",
        not_found_in_database: "Email, mot de passe ou code incorrect.",
      },
    },
    omniauth_callbacks: {
      no_email: "vous n'avez donné aucun email",
      already_linked: "%{email} donne déjà accès à un autre compte",
      now_linked: "%{email} est maintenant lié à ce compte.",
    },
  },
  admins: {
    "paranoid-verification-code": {
      show: {
        attempts:
          "Codes erronés jusqu'ici : %{wrong}. La tentative %{last} n'est pas vérifiée : elle remplace le code par un nouveau, et le compte repart de zéro.",
        show_code: "Montrer le code",
        show_code_note: "Montre le code valable maintenant, qui est nouveau après un remplacement.",
      },
    },
    unlocks: {
      new: {
        answer: "La réponse à votre question de sécurité",
        captcha: "Combien font %{sum} ?",
        captcha_note:
          "L'addition tient lieu de captcha, et un programme peut la résoudre. Une vraie application en demande un plus solide.",
      },
    },
  },
  members: { sessions: { new: { email_link: "M'envoyer un lien" } } },
  teammates: {
    invitations: {
      edit: {
        not_joining:
          "Vous ne souhaitez pas participer ? Vous pouvez refuser, ce qui supprime l'invitation et votre adresse email.",
        decline: "Refuser l'invitation",
      },
    },
  },
  "passkey-users": {
    passkeys: {
      new: {
        add: "Ajouter une clé d'accès",
        name: "Nom",
        name_hint: "Un nom que vous reconnaîtrez, comme celui de l'appareil qui la contient.",
      },
    },
    sessions: {
      new: {
        with_passkey: "Se connecter avec une clé d'accès",
        or_password: "Ou utilisez votre mot de passe :",
      },
    },
    shared: {
      "prompt-messages": {
        cancelled:
          "Rien ne s'est passé : la fenêtre du navigateur a été annulée, ou le délai a expiré. Vous pouvez réessayer.",
        exists: "Cet appareil a déjà une clé d'accès pour ce compte.",
        failed: "Cela n'a pas fonctionné. Rechargez la page et réessayez.",
        insecure:
          "Les clés d'accès ne fonctionnent pas à cette adresse. Il leur faut HTTPS et un nom de domaine, ou localhost.",
        unsupported: "Ce navigateur ne prend pas en charge les clés d'accès.",
      },
    },
  },
  "two-factor-users": {
    sessions: {
      new: {
        code: "Code, si les deux facteurs sont activés",
        code_hint: "Depuis votre application d'authentification, ou un code de secours.",
      },
    },
  },
};
