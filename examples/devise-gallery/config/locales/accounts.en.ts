export const en = {
  devise: {
    omniauth_callbacks: {
      no_email: "you gave no email",
      already_linked: "%{email} already signs in to another account",
      now_linked: "%{email} is now linked to this account.",
    },
  },
  admins: {
    "paranoid-verification-code": {
      show: {
        attempts:
          "Wrong codes so far: %{wrong}. Attempt %{last} is not checked: it replaces the code with a new one, and the count starts again.",
        show_code: "Show me the code",
        show_code_note: "It shows the code that works now, which is a new one after a replacement.",
      },
    },
    unlocks: {
      new: {
        answer: "The answer to your security question",
        captcha: "What is %{sum}?",
        captcha_note:
          "The sum stands in for a captcha, and a program can solve it. A real app needs a stronger one.",
      },
    },
  },
  members: { sessions: { new: { email_link: "Email me a link" } } },
  teammates: {
    invitations: {
      edit: {
        not_joining:
          "Not joining? You can decline, which removes the invitation and your email address.",
        decline: "Decline the invitation",
      },
    },
  },
  "passkey-users": {
    passkeys: {
      new: {
        add: "Add a passkey",
        name: "Name",
        name_hint: "Something you will recognize, such as the device it is on.",
      },
    },
    sessions: {
      new: { with_passkey: "Log in with a passkey", or_password: "Or use your password:" },
    },
    shared: {
      "prompt-messages": {
        cancelled:
          "Nothing happened: the browser's prompt was cancelled, or ran out of time. You can try again.",
        exists: "This device already has a passkey for this account.",
        failed: "That did not work. Reload the page and try again.",
        insecure:
          "Passkeys do not work at this address. They need HTTPS and a domain name, or localhost.",
        unsupported: "This browser does not support passkeys.",
      },
    },
  },
  "two-factor-users": {
    sessions: {
      new: {
        code: "Code, if two-factor is on",
        code_hint: "From your authenticator app, or a backup code.",
      },
    },
  },
};
