export const bs: Record<string, unknown> = {
  activerecord: {
    attributes: {
      user: {
        confirmation_sent_at: null,
        confirmation_token: null,
        confirmed_at: null,
        created_at: null,
        currentPassword: null,
        current_sign_in_at: null,
        current_sign_in_ip: null,
        email: null,
        encrypted_password: null,
        failed_attempts: null,
        last_sign_in_at: null,
        last_sign_in_ip: null,
        locked_at: null,
        password: null,
        passwordConfirmation: null,
        remember_created_at: null,
        rememberMe: null,
        reset_password_sent_at: null,
        reset_password_token: null,
        sign_in_count: null,
        unconfirmed_email: null,
        unlock_token: null,
        updated_at: null,
      },
    },
    models: { user: null },
  },
  devise: {
    confirmations: {
      confirmed: "Vaš račun je potvrđen.",
      new: { resend_confirmation_instructions: null },
      send_instructions:
        "U roku nekoliko minuta ćete primiti e-mail s uputama za potvrdu Vašeg računa.",
      send_paranoid_instructions:
        "Ukoliko se Vaša email adresa nalazi u našoj bazi u roku od nekoliko minuta ćete primiti e-mail s uputama kako potvrditi Vaš račun.",
    },
    failure: {
      already_authenticated: "Već ste prijavljeni.",
      inactive: "Vaš račun još nije aktiviran.",
      invalid: null,
      last_attempt: "Imate još jedan pokušaj prije nego Vaš račun bude zaključan.",
      locked: "Vaš račun je zaključan.",
      not_found_in_database: null,
      timeout: "Vrijeme trajanja Vaše sesije je isteklo. Molimo prijavite se ponovo.",
      unauthenticated: "Za nastavak se morate prijaviti ili registrovati.",
      unconfirmed: "Za nastavak morate potvrditi Vaš račun.",
    },
    mailer: {
      "confirmation-instructions": {
        action: null,
        greeting: null,
        instruction: null,
        subject: "Upute za potvrdu korisničkog računa",
      },
      "email-changed": { greeting: null, message: null, message_unconfirmed: null, subject: null },
      "password-change": { greeting: null, message: null, subject: null },
      "reset-password-instructions": {
        action: null,
        greeting: null,
        instruction: null,
        instruction_2: null,
        instruction_3: null,
        subject: "Upute za promjenu lozinke",
      },
      "unlock-instructions": {
        action: null,
        greeting: null,
        instruction: null,
        message: null,
        subject: "Upute za otključavanje korisničkog računa",
      },
    },
    omniauth_callbacks: {
      failure: 'Nismo Vas u mogućnosti autorizirati sa %{kind} računom zbog "%{reason}".',
      success: "Uspješna autorizacija sa %{kind} računa.",
    },
    passwords: {
      edit: {
        change_my_password: null,
        change_your_password: null,
        confirm_new_password: null,
        new_password: null,
      },
      new: { forgot_your_password: null, send_me_reset_password_instructions: null },
      no_token:
        "Ne možete pristupiti ovoj stranici ako niste kliknuli na link u e-mailu za resetovanje lozinke.",
      send_instructions:
        "U roku nekoliko minuta ćete primiti e-mail s uputama za resetovanje Vaše lozinke.",
      send_paranoid_instructions:
        "Ukoliko se Vaša e-mail adresa nalazi u našoj bazi, u roku nekoliko minuta ćete primiti link za resetovanje lozinke.",
      updated: "Vaša lozinka je uspješno promjenjena. Sad ste prijavljeni.",
      updated_not_active: "Vaša lozinka je uspješno izmijenjena.",
    },
    registrations: {
      destroyed: "Pozdrav! Vaš račun je uspješno obrisan. Nadamo se da ćete se brzo vratiti.",
      edit: {
        are_you_sure: null,
        cancel_my_account: null,
        currently_waiting_confirmation_for_email: null,
        leave_blank_if_you_don_t_want_to_change_it: null,
        title: null,
        unhappy: null,
        update: null,
        we_need_your_current_password_to_confirm_your_changes: null,
      },
      new: { sign_up: null },
      signed_up: "Dobrodošli! Uspješno ste se registrovali.",
      signed_up_but_inactive:
        "Uspješno ste se registrovali. Nažalost, ne možete se prijaviti, jer Vaš račun još nije aktiviran.",
      signed_up_but_locked:
        "Uspješno ste se registrovali. Nažalost, ne možete se prijaviti, jer Vam je račun zaključan.",
      signed_up_but_unconfirmed:
        "Poruka s linkom za potvrdu je poslana na Vašu e-mail adresu. Molimo kliknite na link da aktivirate Vaš račun.",
      update_needs_confirmation:
        "Uspješno ste ažurirali Vaš račun, ali trebamo potvrditi Vašu novu e-mail adresu. Molimo provjerite svoje sanduče i kliknite na link za potvrdu.",
      updated: "Uspješno ste izmjenili Vaš račun.",
      updated_but_not_signed_in: null,
    },
    sessions: {
      already_signed_out: null,
      new: { sign_in: null },
      signed_in: "Uspješno ste se prijavili.",
      signed_out: "Uspješno ste se odjavili.",
    },
    shared: {
      links: {
        back: null,
        didn_t_receive_confirmation_instructions: null,
        didn_t_receive_unlock_instructions: null,
        forgot_your_password: null,
        sign_in: null,
        sign_in_with_provider: null,
        sign_up: null,
      },
      minimum_password_length: null,
    },
    unlocks: {
      new: { resend_unlock_instructions: null },
      send_instructions:
        "U roku nekoliko minuta ćete primiti e-mail s uputama za otključavanje Vašeg računa.",
      send_paranoid_instructions:
        "Ako Vaš račun postoji, na e-mail ćete u roku nekoliko minuta primiti upute kako ga otključati.",
      unlocked: "Vaš račun je uspješno otključan. Molimo prijavite se.",
    },
  },
  errors: {
    messages: {
      already_confirmed: "je već potvrđen, molimo pokušajte se prijaviti",
      confirmation_period_expired:
        "je trebao biti potvrđen tokom perioda %{period}, molimo tražite novi",
      expired: "je istekao, molimo zatražite novi",
      not_found: "nije pronađeno",
      not_locked: "nije zaključan",
      not_saved: {
        few: "%{count} greške sprječavaju sačuvanje %{resource}:",
        many: "%{count} grešaka sprječavaju sačuvanje %{resource}:",
        one: "1 greška sprječava sačuvanje %{resource}:",
        other: "%{count} grešaka sprječavaju sačuvanje %{resource}:",
      },
    },
  },
};
