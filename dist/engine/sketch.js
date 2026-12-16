/** Original pen-and-wash vignettes inset into the trail journal. */
const pages = {
  frames: `
    <path d="M25 146 154 128 191 151 74 168Z" fill="#80693b" fill-opacity=".12" stroke="none"/>
    <g transform="rotate(-13 92 94)">
      <path d="M26 27H141V149H26Z" fill="#efe9d4"/>
      <path d="M32 33H135V125H32Z" fill="#ae916c"/>
      <path d="M32 116 40 95 52 89 73 43 90 81 110 67 135 104V125H32Z" fill="#765838" stroke="none"/>
      <path d="M42 96 62 88 71 55 73 33 78 54 88 81 106 75 119 89M48 124V102L61 98V124M72 96Q79 77 84 96Z" stroke="#432e22" stroke-width="2"/>
      <path d="M39 132H78M39 138H54M59 138H90" stroke="#b09871" stroke-width=".89"/>
    </g>
    <g transform="rotate(9 110 84)">
      <path d="M71 23 177 23 177 159 71 159Z" fill="#e9dcc1" stroke="#806a49"/>
      <path d="M78 30H170V133H78Z" fill="#c6a377" stroke="#a18261"/>
      <circle cx="132" cy="48" r="13" fill="#efd5a1" stroke="none"/>
      <path d="M78 71 90 61 95 64 105 53 114 60 118 56 119 59 130 53 141 60 156 50 170 63V84H78Z" stroke="none" fill="#967451"/>
      <path d="M78 73Q123 56 170 71V96H164C159 72 92 71 86 98H78Z" fill="#513620" stroke="#53351d" stroke-width="2"/>
      <path d="M78 67Q124 48 170 65M84 71V65M93 70V62M101 68V60M110 66V59M119 66V57M127 65V57M136 65V58M145 66V59M154 68V60M164 70V63" stroke="#473420" stroke-width="1.3"/>
      <path d="M78 98H170M78 107H108M80 111H116M108 116H135M135 105H170M144 109H170M115 123H155" stroke="#8e714c" stroke-width=".83"/>
      <path d="M78 110 88 115 99 114 110 131 78 132Z M157 130l3-14 3 6 6-10V132Z" fill="#55351e"/>
      <path d="M137 101q-2 9-16 9l4-5m-4 5 5 3" stroke="#583821" stroke-width="1.8"/>
      <path d="M92 141q1-3 3-2l1 3 3-4 2 3 3-2 2 2 2-1 3 2 2-3 2 3 2-3 7 3 4-2 3 2 5-2 5 1 4-1 4 2m-42 6 3-3 2 2 4-1 2 3 4-3 2 2 5-1 1 2 4-3 3 2 2-1 3 1" stroke="#78513a" stroke-width="1"/>
    </g>
    <path d="M57 155 79 161m30 3 43 4" opacity=".34"/>
  `,
  seeds: `
    <path d="M22 135q46 25 135 20l22 4-76 6-84-12z" fill="#80693b" fill-opacity=".12" stroke="none"/>
    <g transform="rotate(-14 84 96)">
      <path d="M31 34 107 34 109 148 31 147Z" fill="#c1b18d"/>
      <path d="M31 34 67 61 107 34M32 146 66 112 108 148M35 41 35 143" stroke="#766745" stroke-width="1"/>
      <path d="M38 131 43 57 60 51 84 72 77 136Z" fill="#bcb58c" stroke="none"/>
    </g>
    <g transform="rotate(11 99 90)">
      <path d="M59 26 143 26 145 146 59 145Z" fill="#d2c19a"/>
      <path d="M60 26 62 37 141 37 143 26Z" fill="#b09b74" stroke="#735d45"/>
      <path d="M64 44 138 44 139 138 65 139Z" fill="#ebe4cf" stroke="#907654" stroke-width=".75"/>
      <path d="M83 120Q105 99 101 73m-9 37q-8-1-18-15 17-2 18 15zm8-19q10-12 26-9-9 16-26 9zm-9 21q17-13 30-7-11 13-30 7z" fill="#8a965d" stroke="#4f5c3b" stroke-width="1.7"/>
      <path d="M100 58q0-12 6-8l3 11q9-12 11-2l-5 7q13-2 9 5l-10 3q10 8 3 10l-8-5q1 10-6 10l-3-9q-10 10-11 3l5-8q-13 4-12-4l11-4q-12-8-4-10l9 5q-5-14 2-4Z" fill="#e1ae43" stroke="#8e6830"/>
      <circle cx="103" cy="69" r="9" fill="#8a6236"/>
      <path d="M98 68 101 72m-1-9 7 11m-2-10 4 5m-8 7 7-11m-11 7 6-9m-29 65 27-1m6 0 11-1m-45 6 36-1" stroke="#664925" stroke-width=".9"/>
      <path d="M119 126q8-11 13-1 0 14-10 10-5-4-3-9Z" fill="#758956" stroke="none" fill-opacity=".67"/>
    </g>
    <path d="M151 115q-7-16 8-17 7 11-8 17zm16 21q1-15 13-9 0 10-13 9zm-6 7q-14 14-15 1 4-6 15-1Z" fill="#624c35"/>
    <path d="M152 112 157 101m12 33 9-6m-19 15-11 2" stroke="#e8dcbc" stroke-width=".9"/>
    <path d="M34 157 146 164m-46 2 44 2m-71-7 12 3" opacity=".3"/>
  `,
  alley: `
    <path d="M37 29Q27 75 28 147l121 12 30-120-128-7Z" fill="#e1dec5" stroke="#afa782" transform="rotate(6 100 90)"/>
    <path d="M40 43 159 56M36 58l120 13M34 73l117 13M30 89l119 12M31 105l112 11M29 119l112 14M29 136l110 12" stroke="#859a9a" stroke-width=".8" opacity=".6"/>
    <path d="m49 37-12 107" stroke="#bd7a6e" stroke-width="1"/>
    <path fill="#89945d" fill-opacity=".72" d="M55 126 41 93 48 89 46 79 58 76 63 63 73 70 78 82 88 86 83 99 78 103 83 119Z M94 130 90 104 96 100 95 92 101 86 106 88 118 73 123 79 131 80 135 93 140 99 132 108 126 112 127 129Z"/>
    <g stroke="#646945" stroke-width="1.5"><path d="M66 137 62 91m2 32-15-16m15 8 11-27m37 51 3-44m0 21 9-17m-11 23-11-18M49 139l96 6"/></g>
    <path d="M72 79q2-9 10-10l-2-9m14 14 2-11m-2 11q5 1 11 8l-1 6-14-1-2 25" stroke="#855d30" stroke-width="3"/><path d="m80 59 3 1m11 1 4 2" stroke="#855d30" stroke-width="5"/>
    <path d="M149 27q-11-4-10 7l13 22q3 6 9 2l1-2q2-3-7-18m-6-3 8 17q2 3-2 3l-9-17" stroke="#555845" stroke-width="2.2"/>
    <path d="M19 157q63 8 139 8m-127-6 79 7" opacity=".3" stroke-width="1"/>
  `,
  chapel: `
    <path fill="#c6a147" fill-opacity=".5" stroke="none" d="m15 123 88-38 64 19-43 32-62-4Z"/>
    <path fill="#d8ae5b" d="M15 66 44 54l40 31 69-62-24 56 60-23-44 62-43 17-44-31-13-41Z"/>
    <path fill="#e4bf6c" d="M84 85 153 23l-51 112Z"/>
    <path fill="#c08f37" d="m102 135 27-56 60-23-57 43Z"/>
    <path d="M44 54 67 86l35 49-18-50M45 63l17 30-4 11m44 31 43-17-13-19m-3-20 3 20M15 66l29-12"/>
    <path d="m73 99 14 19m-18-18 17 20m20 9 20-40m-17 42 17-33m-9 26 10-19m22 3 13-21m-9 21 10-17m-76-6 50-45m-46 45 38-34m-40 38 26-21" stroke-width=".7" opacity=".65"/>
    <path d="M31 145q50-5 124-3m-46 5q31-3 57-1m-122 5 78 1m20 5-59-1" opacity=".4"/>
  `,
  home: `
    <g transform="rotate(-8 99 90)">
      <path d="m12 46 172-5 4 105-173 3Z" fill="#e8e4d3" stroke="#817e67"/>
      <path d="m20 54 154-5 4 87-153 5Z" fill="#b9c9b9" stroke="#777b66"/>
      <path d="m23 88 16-9 16-14 40 22 17-15 17 11 45-7 2 39-154 6Z" fill="#8a9988" stroke="#616d5f" stroke-width=".8"/>
      <path d="M22 104q8-11 29-8l15 2q36 8 57-2 17-7 53 4l1 36-152 5Z" fill="#939c5e" stroke-width="1"/>
      <path d="M72 105q37-8 43-3 6 2-9 9l-10 5 9 13-30 3-9-9 31-16Z" fill="#bac5b0" stroke-width=".8"/>
      <g fill="#c1b595" stroke-width=".8"><path d="M117 94V57h17v24h8V63l16 1 7 28-14 5Z"/><path d="M132 84V72h16v16zm-9-21v24m6-24v22m19-17v13m5-13v16"/></g>
      <path d="M36 109V82m14 31V88m-16 15-3-19m15 17-5-8m81 20v-9m5 7 4-4m17 16 1-19m2 19 3-13" stroke-width="2" stroke="#536341"/>
      <g fill="#596b45" stroke="#465b43"><path d="M30 85q-5-22 8-17 9-12 12 12l-4 8-8 3Z"/><path d="M45 91q-4-15 7-14 10-7 10 5 7 14-9 12Z"/></g>
      <circle cx="158" cy="61" r="20" stroke="#9c5e37" stroke-width="1.35" opacity=".82" stroke-dasharray="3 1"/><circle cx="158" cy="61" r="15" stroke="#9c5e37" stroke-dasharray="21 4" stroke-width=".9"/><path d="M135 58q16 4 50-3m-50 9q28 3 51-4m-47 10q16 2 45-3" stroke="#9c5e37" stroke-width="1"/>
    </g>
    <path d="M30 157 164 141m-90 13 99-12" opacity=".4"/>
  `
};
export function drawSketch(id) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 202 182" fill="none" stroke="#4d4c37" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">${pages[id] || ''}</svg>`;
}
