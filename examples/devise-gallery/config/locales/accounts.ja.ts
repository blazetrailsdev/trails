export const ja = {
  attributes: {
    email: "Eメール",
    password: "パスワード",
    passwordConfirmation: "パスワード（確認用）",
    currentPassword: "現在のパスワード",
    rememberMe: "ログインを記憶する",
    reset_password_token: "パスワードリセット用トークン",
    unlock_token: "ロック解除用トークン",
  },
  activerecord: {
    models: {
      member: { other: "メンバー" },
      teammate: { other: "チームメイト" },
      admin: { other: "管理者" },
      everything: { other: "全機能アカウント" },
      passkey_user: { other: "パスキーユーザー" },
      two_factor_user: { other: "二要素認証ユーザー" },
    },
  },
  devise: {
    registrations: {
      member: { signed_up: "ようこそ！ログイン用のリンクをメールアドレスに送信しました。" },
    },
    failure: {
      everything: {
        second_factor_required:
          "パスワードと二つ目の要素でログインしてください。この方法では二つ目の要素を確認できません。",
      },
      teammate: {
        already_authenticated:
          "すでにチームメイトとしてログインしています。1つのブラウザでログインできるチームメイトは1人だけです。招待メールのリンクを開いた場合は、下のボタンからログアウトして、もう一度リンクを開いてください。",
      },
      two_factor_user: {
        invalid: "Eメール、パスワードまたはコードが違います。",
        not_found_in_database: "Eメール、パスワードまたはコードが違います。",
      },
    },
    omniauth_callbacks: {
      no_email: "メールアドレスが入力されていません",
      already_linked: "%{email} はすでに別のアカウントのログインに使われています",
      now_linked: "%{email} をこのアカウントに連携しました。",
      no_id: "プロバイダーから ID が送られてきませんでした",
      email_taken:
        "このメールアドレスのアカウントがすでにあります。先にそのアカウントでログインしてから、アカウントのページで連携してください",
    },
  },
  admins: {
    "paranoid-verification-code": {
      show: {
        attempts:
          "これまでに間違えた回数: %{wrong}。%{last}回目の入力は確認されず、コードが新しいものに置き換わり、回数は最初から数え直されます。",
        show_code: "コードを表示する",
        show_code_note: "現在有効なコードを表示します。置き換わった後は新しいコードになります。",
      },
    },
    unlocks: {
      new: {
        answer: "セキュリティ質問の答え",
        captcha: "%{sum} はいくつですか？",
        captcha_note:
          "この足し算はキャプチャの代わりで、プログラムでも解けます。実際のアプリにはより強力なものが必要です。",
      },
    },
  },
  members: { sessions: { new: { email_link: "リンクをメールで送る" } } },
  teammates: {
    invitations: {
      edit: {
        not_joining: "参加しませんか？辞退すると、招待とあなたのメールアドレスが削除されます。",
        decline: "招待を辞退する",
      },
    },
  },
  "passkey-users": {
    passkeys: {
      new: {
        add: "パスキーを追加する",
        name: "名前",
        name_hint: "保存先の端末名など、見分けやすい名前を付けてください。",
      },
    },
    sessions: {
      new: { with_passkey: "パスキーでログインする", or_password: "またはパスワードを使う:" },
    },
    "second-factor-webauthn-credentials": {
      new: {
        add: "セキュリティキーを追加する",
        name_hint: "保管場所など、見分けやすい名前を付けてください。",
      },
    },
    "two-factor-authentications": {
      new: {
        heading: "セキュリティキーを使ってください",
        hint: "パスワードは正しく入力されました。次に、このアカウントに追加したセキュリティキーまたはパスキーを使ってください。",
        use: "キーを使う",
      },
    },
    shared: {
      "prompt-messages": {
        cancelled:
          "ブラウザの確認画面がキャンセルされたか、時間切れになりました。もう一度お試しください。",
        exists: "この端末またはキーは、すでにこのアカウントに登録されています。",
        failed: "うまくいきませんでした。ページを再読み込みして、もう一度お試しください。",
        insecure:
          "このアドレスではパスキーもセキュリティキーも使えません。HTTPSとドメイン名、またはlocalhostが必要です。",
        unsupported: "このブラウザはパスキーにもセキュリティキーにも対応していません。",
      },
    },
  },
  "two-factor-users": {
    sessions: {
      new: {
        code: "コード（二要素認証が有効な場合）",
        code_hint: "認証アプリのコード、またはバックアップコード。",
      },
    },
  },
};
