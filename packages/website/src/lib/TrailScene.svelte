<svg viewBox="0 0 1440 640" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs>
    <linearGradient id="trail" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd98a" /><stop offset="1" stop-color="#fff3d9" /></linearGradient>
  </defs>
  <circle class="sun" cx="720" cy="250" r="150" />
  <use href="#hills" transform="matrix(-1 0 0 1 1 0)" />
  <use href="#hills" transform="matrix(-1 0 0 1 2879 0)" />
  <g id="hills">
    <path class="far" d="M0 330 C120 250 190 210 290 250 S430 180 540 262 S760 330 860 250 S1040 150 1160 228 S1350 240 1440 200 V640H0Z" />
    <path class="far-shade" d="M1040 178 C1085 168 1125 190 1160 228 C1210 262 1290 246 1440 200 V640 H980 C1090 460 1000 300 1040 178Z" />
    <path class="mid" d="M0 400 C160 320 300 330 420 380 S640 420 760 380 S1020 300 1180 350 S1380 380 1440 340 V640H0Z" />
    <path class="mid-shade" d="M420 380 C520 412 640 420 760 380 C700 460 560 500 500 640 H280 C330 540 440 470 420 380Z" />
    <path class="near" d="M0 470 C200 410 420 430 640 470 S1120 500 1440 420 V640H0Z" />
    <path class="nearest" d="M0 560 C260 490 520 500 720 520 S1240 540 1440 500 V640H0Z" />
    <path class="trees" d="M96 560l34-120 34 120ZM104 510l26-100 26 100ZM186 556l26-92 26 92ZM1270 540l36-130 36 130ZM1278 486l28-104 28 104ZM1364 532l24-88 24 88ZM1206 544l20-70 20 70Z" />
  </g>
  <path fill="url(#trail)" d="M664 640 C690 590 700 560 690 530 C660 490 520 480 440 440 C380 412 330 400 300 384 C360 396 420 402 480 428 C570 466 690 470 720 508 C750 470 870 470 960 428 C1020 402 1080 380 1150 360 C1120 384 1050 412 1000 440 C920 484 780 490 752 530 C742 560 752 590 780 640Z" />
  <use href="#ground" transform="matrix(-1 0 0 1 1 0)" />
  <use href="#ground" transform="matrix(-1 0 0 1 2879 0)" />
  <path id="ground" fill="#3d2416" d="M0 641V600C220 560 420 610 560 641ZM880 641C1040 600 1260 570 1440 590V641Z" />
</svg>

<style>
  svg { --sun: #ffe08f; --far: #f7b04a; --far-shade: #ee9a33; --mid: #ec7a24; --mid-shade: #dc6717; --near: #c2470a; --nearest: #7d3310; --trees: #4a2110; display: block; overflow: visible; width: 100%; max-width: 1500px; height: clamp(360px, 36vw, 540px); margin: clamp(-110px, -7vw, -30px) auto 0; }
  :global(html.dark) svg { --sun: #4a2d18; --far: #5a3018; --far-shade: #4d2814; --mid: #7a3812; --mid-shade: #6b2f0e; --near: #8f3a0c; --nearest: #5a2610; --trees: #24110a; }
  .sun { fill: var(--sun); }
  .far { fill: var(--far); }
  .far-shade { fill: var(--far-shade); }
  .mid { fill: var(--mid); }
  .mid-shade { fill: var(--mid-shade); }
  .near { fill: var(--near); }
  .nearest { fill: var(--nearest); }
  .trees { fill: var(--trees); }
</style>
