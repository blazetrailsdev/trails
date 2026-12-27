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
  "two-factor-users": {
    sessions: {
      new: {
        code: "Code, if two-factor is on",
        code_hint: "From your authenticator app, or a backup code.",
      },
    },
  },
};
