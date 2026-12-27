export const es = {
  attributes: {
    email: "Email",
    password: "Contraseña",
    passwordConfirmation: "Confirmación de la contraseña",
    currentPassword: "Contraseña actual",
    rememberMe: "Recordarme",
    reset_password_token: "Código para restablecer contraseña",
    unlock_token: "Código de desbloqueo",
  },
  activerecord: {
    models: {
      user: { one: "Usuario", other: "Usuarios" },
      member: { one: "Miembro", other: "Miembros" },
      teammate: { one: "Compañero", other: "Compañeros" },
      admin: { one: "Administrador", other: "Administradores" },
      two_factor_user: { one: "Usuario con dos factores", other: "Usuarios con dos factores" },
    },
  },
  devise: {
    registrations: {
      member: {
        signed_up: "¡Bienvenido! Se ha enviado un enlace de acceso a tu correo electrónico.",
      },
    },
    failure: {
      teammate: {
        already_authenticated:
          "Ya has iniciado sesión como compañero, y un navegador solo mantiene la sesión de un compañero a la vez. Si has seguido el enlace de una invitación, cierra la sesión en la parte superior de la página y vuelve a seguirlo.",
      },
      two_factor_user: {
        invalid: "Email, contraseña o código inválidos.",
        not_found_in_database: "Email, contraseña o código inválidos.",
      },
    },
    omniauth_callbacks: {
      no_email: "no has indicado ningún email",
      already_linked: "%{email} ya da acceso a otra cuenta",
      now_linked: "%{email} ya está vinculado a esta cuenta.",
    },
    shared: {
      minimum_password_length: {
        one: "(%{count} carácter como mínimo)",
        other: "(%{count} caracteres como mínimo)",
      },
    },
  },
  admins: {
    "paranoid-verification-code": {
      show: {
        attempts:
          "Códigos incorrectos hasta ahora: %{wrong}. El intento %{last} no se comprueba: sustituye el código por uno nuevo y la cuenta empieza de cero.",
        show_code: "Mostrar el código",
        show_code_note:
          "Muestra el código que funciona ahora, que es uno nuevo si se ha sustituido.",
      },
    },
    unlocks: {
      new: {
        answer: "La respuesta a tu pregunta de seguridad",
        captcha: "¿Cuánto es %{sum}?",
        captcha_note:
          "La suma hace las veces de captcha, y un programa puede resolverla. Una aplicación real necesita uno más fuerte.",
      },
    },
  },
  members: { sessions: { new: { email_link: "Enviarme un enlace" } } },
  teammates: {
    invitations: {
      edit: {
        not_joining:
          "¿No quieres unirte? Puedes rechazar la invitación, lo que la elimina junto con tu dirección de email.",
        decline: "Rechazar la invitación",
      },
    },
  },
  "two-factor-users": {
    sessions: {
      new: {
        code: "Código, si los dos factores están activados",
        code_hint: "De tu aplicación de autenticación, o un código de respaldo.",
      },
    },
  },
  errors: {
    messages: {
      not_saved: {
        one: "No se pudo guardar %{resource} debido a un error:",
        other: "No se pudo guardar %{resource} debido a %{count} errores:",
      },
    },
  },
};
