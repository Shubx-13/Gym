/* Original minimalist inline SVG diagrams for floor/chair/wall movements without machine photos. */
export function getMovementDiagramSvg(key) {
  const wrap = (label, body) => `
    <svg class="move-diagram" viewBox="0 0 240 120" role="img" aria-label="${label}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
      <line x1="16" y1="104" x2="224" y2="104" stroke="rgba(255,255,255,0.28)" stroke-width="2"/>
      ${body}
    </svg>`;
  switch (key) {
    case "sit_to_stand":
      return wrap("Chair sit-to-stand diagram", `
        <rect x="44" y="64" width="46" height="6" rx="2" stroke="#38bdf8"/>
        <line x1="50" y1="70" x2="50" y2="104" stroke="#38bdf8"/>
        <line x1="84" y1="70" x2="84" y2="104" stroke="#38bdf8"/>
        <circle cx="72" cy="30" r="8" stroke="#fb923c"/>
        <path d="M72 38 L68 62 L92 66 L94 104" stroke="#fb923c"/>
        <path d="M126 60 L150 60" stroke="rgba(251,146,60,0.55)" stroke-width="2.5" stroke-dasharray="4 4"/>
        <circle cx="176" cy="20" r="8" stroke="#f6f3ee"/>
        <path d="M176 28 L176 62 L176 104 M176 42 L192 50" stroke="#f6f3ee"/>
      `);
    case "heel_raise":
      return wrap("Seated heel raise diagram", `
        <rect x="76" y="62" width="48" height="6" rx="2" stroke="#38bdf8"/>
        <line x1="82" y1="68" x2="82" y2="104" stroke="#38bdf8"/>
        <circle cx="96" cy="28" r="8" stroke="#f6f3ee"/>
        <path d="M96 36 L96 62 L128 62 L134 94 L148 102" stroke="#fb923c"/>
        <path d="M134 84 L134 70 M129 75 L134 70 L139 75" stroke="#fb923c" stroke-width="2.5"/>
      `);
    case "glute_bridge":
      return wrap("Floor glute bridge diagram", `
        <circle cx="48" cy="88" r="8" stroke="#f6f3ee"/>
        <path d="M56 90 L114 66 L158 76 L168 104" stroke="#fb923c"/>
        <path d="M56 96 L112 96" stroke="rgba(255,255,255,0.38)" stroke-width="2.2"/>
        <path d="M114 58 L114 44 M109 49 L114 44 L119 49" stroke="#38bdf8" stroke-width="2.5"/>
      `);
    case "heel_taps":
      return wrap("Alternating heel taps diagram", `
        <circle cx="52" cy="88" r="8" stroke="#f6f3ee"/>
        <path d="M60 92 L124 92" stroke="#f6f3ee"/>
        <path d="M124 92 L148 56 L176 74" stroke="#fb923c"/>
        <path d="M124 92 L152 64 L166 100" stroke="#38bdf8" stroke-dasharray="4 3"/>
        <path d="M178 82 L170 98" stroke="#38bdf8" stroke-width="2"/>
      `);
    case "seated_march":
      return wrap("Seated march diagram", `
        <rect x="76" y="64" width="46" height="6" rx="2" stroke="#38bdf8"/>
        <line x1="82" y1="70" x2="82" y2="104" stroke="#38bdf8"/>
        <circle cx="96" cy="28" r="8" stroke="#f6f3ee"/>
        <path d="M96 36 L96 64 L126 52 L142 78" stroke="#fb923c"/>
        <path d="M96 64 L124 70 L126 104" stroke="rgba(255,255,255,0.45)"/>
      `);
    case "wall_push_up":
      return wrap("Wall push-up diagram", `
        <line x1="184" y1="14" x2="184" y2="104" stroke="#38bdf8" stroke-width="5"/>
        <circle cx="136" cy="30" r="8" stroke="#f6f3ee"/>
        <path d="M134 38 L108 104" stroke="#f6f3ee"/>
        <path d="M132 48 L162 56 L182 48" stroke="#fb923c"/>
      `);
    case "wrist_ext":
      return wrap("Supported wrist extension diagram", `
        <path d="M52 64 L138 64" stroke="#38bdf8" stroke-width="6"/>
        <path d="M138 64 L166 50 L182 54" stroke="#fb923c"/>
        <path d="M164 40 L168 28 M161 33 L168 28 L173 34" stroke="#fb923c" stroke-width="2.2"/>
        <circle cx="182" cy="54" r="5" fill="#fb923c" stroke="none"/>
      `);
    case "walk":
    default:
      return wrap("Easy flat walk diagram", `
        <circle cx="120" cy="24" r="8" stroke="#f6f3ee"/>
        <path d="M120 32 L118 62 L98 104 M118 62 L142 104 M118 44 L98 56 M118 44 L142 54" stroke="#38bdf8"/>
        <path d="M52 60 L78 60 M162 60 L190 60" stroke="rgba(56,189,248,0.45)" stroke-dasharray="4 4"/>
      `);
  }
}
