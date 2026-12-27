export const es = {
  devise: {
    passwordless: {
      not_found_in_database: "No se ha encontrado ningún usuario con ese email",
      magic_link_sent:
        "Se ha enviado un enlace de acceso a tu correo electrónico. Sigue el enlace para iniciar sesión en tu cuenta.",
      magic_link_sent_paranoid:
        "Si tu cuenta existe, recibirás un correo con un enlace de acceso. Sigue el enlace para iniciar sesión en tu cuenta.",
    },
    failure: { magic_link_invalid: "El enlace de acceso no es válido o ha caducado." },
    mailer: {
      "magic-link": {
        subject: "Aquí tienes tu enlace mágico de acceso ✨",
        greeting: "¡Hola %{recipient}!",
        instruction: "Puedes iniciar sesión con el siguiente enlace:",
        action: "Iniciar sesión en mi cuenta",
        expires: "El enlace caducará en %{time}.",
      },
    },
  },
};
