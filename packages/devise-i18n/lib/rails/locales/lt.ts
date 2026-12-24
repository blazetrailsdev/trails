export const lt: Record<string, unknown> = {
  activerecord: {
    attributes: {
      user: {
        confirmation_sent_at: "Patvirtinimas išsiųstas",
        confirmation_token: "Patvirtinimo žymė",
        confirmed_at: "Patvirtinta",
        created_at: "Sukurta",
        currentPassword: "Dabartinis slaptažodis",
        current_sign_in_at: "Dabartinis prisijungimas",
        current_sign_in_ip: "Dabartinio prisijungimo IP",
        email: "El. paštas",
        encrypted_password: "Užšifruotas slaptažodis",
        failed_attempts: "Nepavykę bandymai",
        last_sign_in_at: "Paskutinį kartą prisijungta",
        last_sign_in_ip: "Paskutinio prisijungimo IP",
        locked_at: "Užblokuota",
        password: "Slaptažodis",
        passwordConfirmation: "Slaptažodžio patvirtinimas",
        remember_created_at: "Priminti mane sukurta",
        rememberMe: "Prisiminti mane",
        reset_password_sent_at: "Slaptažodžio nustatymas iš naujo išsiųstas",
        reset_password_token: "Slaptažodžio nustatymo iš naujo žymė",
        sign_in_count: "Prisijungta kartų",
        unconfirmed_email: "Nepatvirtintas slaptažodis",
        unlock_token: "Atblokuoti žymę",
        updated_at: "Atnaujinta",
      },
    },
    models: { user: { one: null, few: null, many: null, other: null } },
  },
  devise: {
    confirmations: {
      confirmed: "Jūsų el. pašto adresas sėkmingai patvirtintas.",
      new: { resend_confirmation_instructions: null },
      send_instructions:
        "Už keleto minučių sulauksite elektroninio laiško su instrukcijomis kaip patvirtinti jūsų vartotojo paskyrą.",
      send_paranoid_instructions:
        "Jei esatę prisiregistravę šiuo e-pašto adresu, už keleto minučių sulauksite elektroninio laiško su instrukcijomis kaip patvirtinti jūsų vartotojo paskyrą",
    },
    failure: {
      already_authenticated: "Jūs jau prisijungęs.",
      inactive: "Jūsų paskyra dar neaktyvuota.",
      invalid: "Nevalidus slaptažodis arba %{authentication_keys}.",
      last_attempt: "Jums liko paskutinis bandymas prieš užblokuojant paskyrą.",
      locked: "Jūsų paskyra laikinai užblokuota.",
      not_found_in_database: "Nevalidus slaptažodis arba  %{authentication_keys}.",
      timeout: "Jūsų sesija baigta. Prisijunkite iš naujo norėdami tęsti.",
      unauthenticated: "Būtina prisijungti arba prisiregistruoti prieš tęsiant.",
      unconfirmed: "Būtina patvirtinti e-pašto adresą prieš tęsiant.",
    },
    mailer: {
      "confirmation-instructions": {
        action: "Patvirtinti mano paskyrą",
        greeting: "Sveiki %{recipient}!",
        instruction: null,
        subject: "Paskyros patvirtinimo instrukcijos",
      },
      "email-changed": {
        greeting: "Sveiki %{recipient}!",
        message: null,
        message_unconfirmed: null,
        subject: "El. paštas pakeistas",
      },
      "password-change": {
        greeting: "Sveiki %{recipient}!",
        message: null,
        subject: "Slaptažodis pakeistas",
      },
      "reset-password-instructions": {
        action: "Pakeisti mano slaptažodį",
        greeting: null,
        instruction: null,
        instruction_2: null,
        instruction_3: null,
        subject: "Slaptažodžio keitimo instrukcijos",
      },
      "unlock-instructions": {
        action: null,
        greeting: null,
        instruction: null,
        message: null,
        subject: "Paskyros atblokavimo instrukcijos",
      },
    },
    omniauth_callbacks: {
      failure: 'Nepavyko autentikaciją per %{kind}, klaida: "%{reason}".',
      success: "Sėkmingai prisijungėte su savo %{kind} paskyra.",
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
        "Jūs negalite pasiekti šio puslapio tiesiogiai, tą turite padaryti iš slaptažodžio keitimo laiško. Jei jūs atėjote naudodami nuorodą, pateiktą slaptažodžio keitimo laiške, įsitikinkite, kad nukopijavote ją visą.",
      send_instructions:
        "Jūs gausite el. laišką su slaptažodžio pakeitimo instrukcijomis netrukus.",
      send_paranoid_instructions:
        "Jei prisiregistravote šiuo e-pašto adresu, netrukus gausite el. laišką su slaptažodžio pakeitimo instrukcijomis.",
      updated: "Jūsų slaptažodis pakeistas sėkmingai. Jūs esate prisijungę.",
      updated_not_active: "Jūsų slaptažodis pakeistas sėkmingai.",
    },
    registrations: {
      destroyed: "Iki! Jūsų paskyra dabar yra panaikinta. Tikimės, kad ateityje sugrįšite.",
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
      signed_up: "Sveiki, jūs sėkmingai prisiregistravote.",
      signed_up_but_inactive:
        "Jūs sėkmingai prisiregistravote. Deja dar negalime jūsų prijungti, nes jūsų paskyra nėra aktyvuota.",
      signed_up_but_locked:
        "Jūs sėkmingai prisiregistravote. Deja dar negalime jūsų prijungti, nes jūsų paskyra laikinai užblokuota.",
      signed_up_but_unconfirmed:
        "El. laiškas buvo išsiųstas jūsų pateiktu adresu. Sekite nuorodą laiške paskyrai aktyvuoti.",
      update_needs_confirmation:
        "Jūsų paskyra sėkmingai atnaujinta, tačiau mums reikia patvirtinti jūsų naują el. pašto adresą. Prašome pasitikrinkite savo e-paštą ir sekite instrukcijas laiške.",
      updated: "Jūsų duomenys sėkmingai atnaujinti.",
      updated_but_not_signed_in: null,
    },
    sessions: {
      already_signed_out: "Jau esate atsijungę.",
      new: { sign_in: null },
      signed_in: "Jūs prisijungėte.",
      signed_out: "Sėkmingai atsijungėte iš savo paskyros.",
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
      minimum_password_length: { one: null, few: null, many: null, other: null },
    },
    unlocks: {
      new: { resend_unlock_instructions: null },
      send_instructions:
        "Netrukus sulauksite el. laiško su instrukcijomis, kaip atblokuoti paskyrą.",
      send_paranoid_instructions:
        "Jei registracijai naudojote šį e-pašto adresą, netrukus sulauksite el. laiško su instrukcijomis, kaip atblokuoti paskyrą.",
      unlocked: "Jūsų paskyra atblokuota. Prisijunkite prie paskyros darbui tęsti.",
    },
  },
  errors: {
    messages: {
      already_confirmed: "jau buvo patvirtintas, pamėginkite prisijungti",
      confirmation_period_expired: "privalo būti patvirtintas per %{period}.",
      expired: "nebegalioja, aktyvuokite naują",
      not_found: "nerastas",
      not_locked: "nebuvo užblokuota",
      not_saved: { one: null, few: null, many: null, other: null },
    },
  },
};
