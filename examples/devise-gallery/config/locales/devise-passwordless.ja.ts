export const ja = {
  devise: {
    passwordless: {
      not_found_in_database: "そのメールアドレスのユーザーは見つかりませんでした",
      magic_link_sent:
        "ログイン用のリンクをメールアドレスに送信しました。リンクを開いてログインしてください。",
      magic_link_sent_paranoid:
        "アカウントが存在する場合、ログイン用のリンクを記載したメールが届きます。リンクを開いてログインしてください。",
    },
    failure: { magic_link_invalid: "ログイン用のリンクが無効か、有効期限が切れています。" },
    mailer: {
      "magic-link": {
        subject: "ログイン用のマジックリンクです ✨",
        greeting: "%{recipient}様",
        instruction: "以下のリンクからログインできます。",
        action: "アカウントにログインする",
        expires: "リンクの有効期限は%{time}です。",
      },
    },
  },
};
