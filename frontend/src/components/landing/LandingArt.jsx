const ink = '#172044';
const paper = '#fffdf3';
const red = '#ff735b';
const blue = '#839eff';
const gold = '#ffd451';
const mint = '#70e2bb';
const lavender = '#c9afff';

function Drawing({ children, viewBox = '0 0 64 64', className, weight = 3 }) {
  return (
    <svg aria-hidden="true" className={className} viewBox={viewBox} fill="none" stroke={ink}
      strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

function Spark({ x, y, size = 1, color = gold }) {
  return (
    <path transform={`translate(${x} ${y}) scale(${size})`} fill={color}
      d="M0-22 Q3-3 18 0 Q3 2 0 22 Q-3 3-18 0 Q-3-3 0-22Z" />
  );
}

function Smile({ x, y, scale = 1 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} fill={ink}>
      <ellipse cx="-8" cy="-3" rx="2" ry="4" />
      <ellipse cx="8" cy="-3" rx="2" ry="4" />
      <path d="M-6 6Q0 14 6 6" fill="none" />
    </g>
  );
}

const stickers = {
  feed: (
    <g transform="rotate(-10 32 32)">
      <rect x="15" y="13" width="42" height="44" rx="5" fill={red} />
      <rect x="7" y="6" width="42" height="44" rx="5" fill={paper} />
      <path d="M14 13H42V33H14Z" fill={blue} />
      <path d="M14 30L23 21L29 27L36 22L42 29V33H14Z" fill={mint} />
      <path d="M14 42H33" />
    </g>
  ),
  talks: (
    <g>
      <path d="M50 19Q60 20 60 31V40Q60 48 52 49V58L40 50H27Q19 50 19 41V29Q19 19 28 19Z" fill={mint} />
      <path d="M5 17Q5 7 17 7H35Q46 7 46 18V27Q46 37 36 37H24L12 46V36Q5 35 5 26Z" fill={paper} />
      <path d="M16 22H17M25 22H26M34 22H35" strokeWidth="5" />
    </g>
  ),
  guides: (
    <g transform="rotate(8 32 32)">
      <path d="M5 17H59V54Q44 49 32 57Q20 49 5 54Z" fill={blue} />
      <path d="M8 12Q21 7 32 15Q44 7 56 12V48Q43 44 32 52Q21 44 8 48Z" fill={paper} />
      <path d="M32 15V52M14 23L25 24M14 31L25 32" />
      <path d="M40 11V31L45 26L50 29V10Z" fill={red} />
    </g>
  ),
  circles: (
    <g>
      <circle cx="22" cy="24" r="17" fill={red} />
      <circle cx="43" cy="23" r="17" fill={blue} />
      <circle cx="32" cy="41" r="18" fill={paper} />
      <Smile x={32} y={41} scale={0.8} />
    </g>
  ),
  library: (
    <g transform="rotate(-9 32 32)">
      <path d="M14 7H50V57L32 44L14 57Z" fill={lavender} />
      <path d="M32 34C7 21 29 12 32 22C37 11 56 22 32 34Z" fill={paper} />
    </g>
  ),
  people: (
    <g transform="rotate(8 32 32)">
      <circle cx="40" cy="24" r="19" fill={mint} />
      <path d="M37 18V20M48 18V20M39 27Q43 32 47 27" />
      <circle cx="24" cy="38" r="19" fill={red} />
      <Smile x={24} y={38} scale={0.85} />
    </g>
  ),
  heart: (
    <g transform="rotate(-13 32 32)">
      <path d="M32 57C26 53 3 38 3 23C3 7 22 2 32 17C42 2 61 7 61 23C61 38 38 53 32 57Z" fill={red} />
      <Smile x={32} y={30} />
    </g>
  ),
  star: (
    <g>
      <Spark x={26} y={36} size={1.2} />
      <Spark x={49} y={14} size={0.55} color={paper} />
    </g>
  ),
};

export function Sticker({ name, className }) {
  return <Drawing className={className}>{stickers[name]}</Drawing>;
}

export function Plane({ className }) {
  return (
    <Drawing className={className} viewBox="0 0 224 135" weight={3.5}>
      <path d="M4 128C12 67 123 56 98 100C72 139 20 51 133 52" stroke="currentColor" strokeDasharray="6 10" />
      <path d="M124 38L219 6L182 84L162 58L147 75L145 49Z" fill={paper} />
      <path d="M147 75L145 49L219 6L162 58Z" fill={blue} />
      <path d="M147 75L153 53L162 58Z" fill={ink} />
    </Drawing>
  );
}

// One contour keeps the video, still image and hand-drawn outline aligned.
const frame = 'M31 424C14 182 104 39 341 34C515 30 679 4 812 84C954 170 1005 362 958 526C919 663 780 704 606 721C388 742 197 720 101 631C52 586 39 511 31 424Z';

export function StudioFrame() {
  return (
    <Drawing viewBox="0 0 1000 750" className="lp-frame" weight={4}>
      <defs>
        <clipPath id="lp-studio" clipPathUnits="objectBoundingBox">
          <path transform="scale(.001 .0013333333)" d={frame} />
        </clipPath>
      </defs>
      <path d={frame} />
    </Drawing>
  );
}

export function Basil({ grown }) {
  return (
    <Drawing viewBox="0 0 184 186" className="lp-basil" weight={4}>
      <path d="M15 167Q93 150 172 168Q166 186 15 174Z" fill={ink} stroke="none" opacity=".14" />
      <g className="lp-leaves">
        <path d="M94 113Q77 73 90 35M88 88L53 65M91 74L122 48" />
        <path d="M82 89Q25 103 17 48Q73 36 82 89Z" fill={mint} />
        <path d="M99 70Q90 12 155 17Q154 72 99 70Z" fill={mint} />
        <path d="M86 57Q49 48 65 6Q105 23 86 57Z" fill="#99d568" />
        <path d="M112 62L136 34M72 82L40 61" />
        {grown && <path d="M100 102Q127 59 168 80Q155 119 100 102Z" fill="#99d568" />}
      </g>
      <path d="M49 111H141L131 162Q100 175 61 163Z" fill={red} />
      <rect x="43" y="99" width="104" height="21" rx="6" fill="#ff9a65" />
      <Smile x={95} y={141} scale={1.35} />
      <Spark x={163} y={53} size={0.65} />
      <Spark x={25} y={116} size={0.8} />
    </Drawing>
  );
}

export function GuideCover({ index }) {
  return (
    <Drawing viewBox="0 0 360 145" className="lp-cover" weight={3}>
      <rect width="360" height="145" fill={[mint, '#ffc0a9', '#c7bcff'][index]} stroke="none" />
      <circle cx="180" cy="129" r="115" opacity=".34" fill={paper} stroke="none" />
      <Spark x={71} y={57} size={0.7} color={paper} />
      <Spark x={284} y={98} size={0.55} />
      <g className="lp-cover-object">
        {index === 0 && (
          <g transform="rotate(-10 180 80)">
            <path d="M122 41H226V113H122Z" fill={blue} />
            <path d="M122 41H226V59H122Z" fill={paper} />
            <path d="M131 50H132M139 50H140M147 50H148" strokeWidth="4" />
            <path d="M165 99H186M144 74L157 83L144 92" stroke={paper} strokeWidth="5" />
            <path d="M207 78L254 98L234 103L225 122Z" fill={gold} />
            <path d="M241 48L255 37M246 63L262 61" />
          </g>
        )}
        {index === 1 && (
          <g>
            <path d="M78 107Q116 47 198 92T299 55" strokeDasharray="5 8" />
            <g transform="translate(134 31) scale(1.6) rotate(6 32 32)" strokeWidth="2">{stickers.talks}</g>
            <g transform="translate(101 7) scale(.86)" strokeWidth="3.5">{stickers.heart}</g>
          </g>
        )}
        {index === 2 && (
          <g transform="rotate(12 180 74)">
            <path d="M165 98C163 81 144 80 144 59A36 36 0 0 1 216 59C216 80 196 82 195 98Z" fill={gold} />
            <path d="M165 98H195V116H165ZM171 116Q180 135 189 116" fill={paper} />
            <path d="M165 107H195M125 49L108 45M132 76L116 84M229 40L241 32M234 63L254 66" />
            <Smile x={180} y={60} scale={1.4} />
          </g>
        )}
      </g>
    </Drawing>
  );
}

export function CircleWorld() {
  return (
    <Drawing className="lp-world" viewBox="0 0 540 404" weight={4}>
      <circle cx="265" cy="202" r="150" fill="#88baff" />
      <path d="M131 135Q160 133 165 156T206 178Q249 156 218 126Q176 94 240 82L268 52A150 150 0 0 0 131 135Z" fill={mint} />
      <path d="M398 133Q343 98 332 135Q310 172 353 174Q381 176 359 220Q342 249 393 276A150 150 0 0 0 398 133Z" fill={mint} />
      <path d="M160 310Q178 267 217 287Q281 319 315 288T361 317A150 150 0 0 1 160 310Z" fill={mint} />
      <Smile x={265} y={207} scale={3.5} />
      <path d="M201 227L194 237M216 227L209 237M327 227L320 237M342 227L335 237" />
      <ellipse cx="265" cy="202" rx="241" ry="77" transform="rotate(-25 265 202)" strokeDasharray="8 13" />
      <g className="lp-orbit">
        <g transform="translate(49 102) scale(1.45) rotate(-12 32 32)">{stickers.talks}</g>
        <g transform="translate(368 49) scale(1.45) rotate(21 32 32)">{stickers.heart}</g>
        <g transform="translate(82 263) scale(1.4) rotate(-22 32 32)">{stickers.people}</g>
      </g>
      <Spark x={435} y={264} size={1.45} />
      <Spark x={475} y={226} size={0.68} color={paper} />
      <Spark x={156} y={46} size={0.83} />
    </Drawing>
  );
}
