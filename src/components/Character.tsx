// A bundled-up snow-fort kid, drawn in SVG. Original art for this game.

export type CharacterMood = "normal" | "spy" | "snowy" | "cheer" | "worried";

const SKIN = ["#f8d9bf", "#eebf95", "#d39a6a", "#a8704a", "#7a4c2f", "#f3cfa8"];
const COATS = ["#3d5a80", "#4a4e69", "#2b6777", "#5c4d7d", "#34495e", "#6d597a"];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Math.abs(h);
}

export function Character({
  id,
  hat,
  scarf,
  mood = "normal",
  size = 96,
  className = "",
}: {
  id: string;
  hat: string;
  scarf: string;
  mood?: CharacterMood;
  size?: number;
  className?: string;
}) {
  const h = hash(id);
  const skin = SKIN[h % SKIN.length];
  const coat = COATS[(h >> 3) % COATS.length];
  const pomStyle = (h >> 6) % 3; // 0 pom-pom, 1 tassel, 2 ear flaps
  const uid = `c${h.toString(36)}`;

  return (
    <svg
      viewBox="0 0 100 120"
      width={size}
      height={size * 1.2}
      className={className}
      role="img"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`${uid}-cheek`}>
          <stop offset="0" stopColor="#ff8fa3" stopOpacity="0.7" />
          <stop offset="1" stopColor="#ff8fa3" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* shadow */}
      <ellipse cx="50" cy="115" rx="30" ry="5" fill="#17324d" opacity="0.15" />
      {/* boots */}
      <ellipse cx="38" cy="110" rx="10" ry="6" fill="#3b2a20" />
      <ellipse cx="62" cy="110" rx="10" ry="6" fill="#3b2a20" />
      {/* coat */}
      <path d="M22 106 C20 80 28 64 50 64 C72 64 80 80 78 106 Z" fill={coat} />
      <path d="M50 66 L50 106" stroke="#00000022" strokeWidth="2" />
      <circle cx="50" cy="82" r="2.2" fill="#ffffff88" />
      <circle cx="50" cy="94" r="2.2" fill="#ffffff88" />
      {/* arms + mittens */}
      {mood === "cheer" ? (
        <>
          <path d="M28 76 C18 66 16 54 18 46" stroke={coat} strokeWidth="11" strokeLinecap="round" fill="none" />
          <path d="M72 76 C82 66 84 54 82 46" stroke={coat} strokeWidth="11" strokeLinecap="round" fill="none" />
          <circle cx="18" cy="43" r="7" fill={hat} />
          <circle cx="82" cy="43" r="7" fill={hat} />
        </>
      ) : (
        <>
          <path d="M27 74 C18 82 18 92 22 98" stroke={coat} strokeWidth="11" strokeLinecap="round" fill="none" />
          <path d="M73 74 C82 82 82 92 78 98" stroke={coat} strokeWidth="11" strokeLinecap="round" fill="none" />
          <circle cx="22" cy="100" r="7" fill={hat} />
          <circle cx="78" cy="100" r="7" fill={hat} />
        </>
      )}
      {/* head */}
      <circle cx="50" cy="44" r="23" fill={skin} />
      <circle cx="37" cy="51" r="6" fill={`url(#${uid}-cheek)`} />
      <circle cx="63" cy="51" r="6" fill={`url(#${uid}-cheek)`} />
      {/* face */}
      {mood === "snowy" ? (
        <>
          <circle cx="42" cy="44" r="3.4" fill="white" stroke="#17324d" strokeWidth="1.6" />
          <circle cx="58" cy="44" r="3.4" fill="white" stroke="#17324d" strokeWidth="1.6" />
          <circle cx="42.5" cy="44.5" r="1.2" fill="#17324d" />
          <circle cx="57.5" cy="43.5" r="1.2" fill="#17324d" />
          <path d="M43 56 q3.5 -3 7 0 t7 0" stroke="#17324d" strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      ) : mood === "spy" ? (
        <>
          <path d="M37 42 l9 2" stroke="#17324d" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M63 42 l-9 2" stroke="#17324d" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="42" cy="46" r="2.3" fill="#17324d" />
          <circle cx="58" cy="46" r="2.3" fill="#17324d" />
        </>
      ) : mood === "worried" ? (
        <>
          <circle cx="42" cy="45" r="2.5" fill="#17324d" />
          <circle cx="58" cy="45" r="2.5" fill="#17324d" />
          <path d="M37 38 l8 -2 M63 38 l-8 -2" stroke="#17324d" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="50" cy="56" rx="3.5" ry="2.5" fill="#17324d" />
        </>
      ) : (
        <>
          <circle cx="42" cy="45" r="2.6" fill="#17324d" />
          <circle cx="58" cy="45" r="2.6" fill="#17324d" />
          <circle cx="43" cy="44" r="0.9" fill="white" />
          <circle cx="59" cy="44" r="0.9" fill="white" />
          <path
            d={mood === "cheer" ? "M41 53 Q50 63 59 53 Z" : "M43 54 Q50 59 57 54"}
            stroke="#17324d"
            strokeWidth="2.2"
            fill={mood === "cheer" ? "#c0392b" : "none"}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {/* red bandana (Spy unmasked) */}
      {mood === "spy" && (
        <g>
          <path d="M27 49 C35 47 65 47 73 49 L69 60 C62 70 38 70 31 60 Z" fill="#d62828" />
          <path d="M71 52 l10 -4 l-3 8 z" fill="#b71c1c" />
          <circle cx="40" cy="57" r="1.4" fill="white" />
          <circle cx="50" cy="61" r="1.4" fill="white" />
          <circle cx="60" cy="57" r="1.4" fill="white" />
          <circle cx="46" cy="53" r="1" fill="white" />
          <circle cx="55" cy="53" r="1" fill="white" />
        </g>
      )}
      {/* scarf */}
      <path d="M29 63 C38 70 62 70 71 63 L71 70 C62 77 38 77 29 70 Z" fill={scarf} />
      <path d="M60 70 L66 92 L58 92 L54 72 Z" fill={scarf} />
      <path d="M58 88 L66 88 M58.5 91 L66 91" stroke="#ffffff66" strokeWidth="1.2" />
      <path d="M33 66 L67 66" stroke="#ffffff44" strokeWidth="1.5" strokeDasharray="3 3" />
      {/* hat */}
      <path d="M26 40 C26 16 74 16 74 40 Z" fill={hat} />
      <rect x="24" y="34" width="52" height="9" rx="4.5" fill={hat} />
      <rect x="24" y="34" width="52" height="9" rx="4.5" fill="#ffffff" opacity="0.25" />
      <path d="M34 26 L34 34 M42 22 L42 34 M50 21 L50 34 M58 22 L58 34 M66 26 L66 34" stroke="#00000018" strokeWidth="2" />
      {pomStyle === 0 && <circle cx="50" cy="16" r="7" fill="#ffffff" />}
      {pomStyle === 1 && (
        <>
          <path d="M50 19 C54 12 60 10 64 12" stroke={hat} strokeWidth="4" fill="none" strokeLinecap="round" />
          <circle cx="65" cy="12" r="4.5" fill="#ffffff" />
        </>
      )}
      {pomStyle === 2 && (
        <>
          <circle cx="50" cy="17" r="5" fill={scarf} />
          <path d="M26 42 L24 56 L32 52 Z" fill={hat} />
          <path d="M74 42 L76 56 L68 52 Z" fill={hat} />
        </>
      )}
      {/* covered in snow */}
      {mood === "snowy" && (
        <g fill="#ffffff" stroke="#cfe3f1" strokeWidth="1">
          <path d="M24 34 C26 22 40 18 48 24 C56 16 72 20 76 34 C70 30 64 33 60 30 C54 35 46 30 40 33 C34 29 28 33 24 34 Z" />
          <circle cx="36" cy="80" r="7" />
          <circle cx="62" cy="86" r="8" />
          <circle cx="47" cy="98" r="6" />
          <circle cx="70" cy="70" r="5" />
          <circle cx="30" cy="95" r="5" />
          <circle cx="62" cy="40" r="4" />
          <circle cx="35" cy="50" r="3" />
        </g>
      )}
      {mood === "snowy" && (
        <text x="80" y="22" fontSize="18" fontWeight="700" fill="#17324d" fontFamily="var(--font-sans)">
          ?
        </text>
      )}
    </svg>
  );
}
