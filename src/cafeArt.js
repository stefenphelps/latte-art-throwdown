// Small original vector sprites shared by the casting screen and the trail.
export const baristas = [
  {name:'Pip', skin:'#ffca98', hair:'#643a2a', shirt:'#ffbb46', apron:'#26776c', bg:'#ffe19a'},
  {name:'Coco', skin:'#aa6041', hair:'#382332', shirt:'#f97561', apron:'#604179', bg:'#ffb7a4'},
  {name:'Jun', skin:'#f0ac7b', hair:'#25283c', shirt:'#62c3b9', apron:'#355994', bg:'#a4e4d9'},
];

export function sprite(i) {
  const {skin,hair,shirt,apron} = baristas[i];
  const hats = [
    '<path fill="#ef8151" d="M21 38Q15 17 37 13Q42 3 55 10Q76 8 78 32L66 38Z"/><path fill="#ffad52" d="M20 31Q47 22 74 30L79 38Q53 32 19 41Z"/>',
    '<path fill="#ffbc49" d="M23 34Q50 12 77 34L75 40Q50 25 25 41Z"/><path fill="#ffbc49" d="M53 25Q52 6 65 9Q75 16 58 28Q80 14 81 27Q82 35 57 30Z"/>',
    '<path fill="#40978b" d="M21 34Q24 7 53 10Q76 12 78 35Z"/><path fill="#6aceba" d="M26 33Q51 27 74 31Q101 34 84 39H32Z"/><path fill="#fff6dc" stroke="none" d="M46 17h11v7H46z"/>'
  ];
  return `<svg aria-hidden="true" viewBox="0 0 100 120" fill="${skin}" stroke="#392435" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
    <ellipse cx="50" cy="112" rx="32" ry="5" fill="#5d392e33" stroke="none"/>
    <g class="shoe left"><path fill="${hair}" d="M34 93H47V111H25Q23 104 34 103Z"/></g>
    <g class="shoe right"><path fill="${hair}" d="M53 93H66V103Q78 103 75 111H53Z"/></g>
    <g class="breathe">
      ${i===1?'<g fill="#382332"><circle cx="26" cy="24" r="16"/><circle cx="74" cy="24" r="16"/></g>':''}
      <path fill="${hair}" d="M18 53Q8 19 49 17Q89 12 82 55L87 70Q74 78 55 69L22 74Q10 66 18 53Z"/>
      <path fill="${shirt}" d="M30 69Q15 72 17 91L31 94L50 84L72 93L82 80Q79 67 64 66Z"/>
      <path fill="${apron}" d="M32 65H40L41 78H59L60 65H68L72 100Q50 105 28 100Z"/>
      <path stroke="#ffe5b5" stroke-width="2" fill="none" d="M43 86H56V92Q50 97 43 92Z"/>
      <circle cx="24" cy="92" r="7"/><circle cx="76" cy="87" r="7"/>
      <path fill="#fff6e2" d="M71 72H89L87 85H74Z"/><path fill="none" d="M89 75Q99 75 88 81"/>
      <path class="steam" fill="none" stroke="white" stroke-width="3" d="M79 67q4-3 0-7t0-6"/>
      <circle cx="21" cy="51" r="7"/><circle cx="79" cy="51" r="7"/>
      <path d="M21 46Q23 19 52 21Q81 19 79 51Q80 71 50 72Q18 70 21 46Z"/>
      <path fill="${hair}" d="M18 49Q14 13 50 17Q82 13 81 48Q72 47 66 36Q60 42 46 41L49 35Q40 43 31 42L32 37Z"/>
      ${hats[i]}
      <g fill="#362132" stroke="none"><rect x="34" y="47" width="5" height="9" rx="3"/><rect x="61" y="47" width="5" height="9" rx="3"/></g>
      <path fill="none" stroke-width="2" d="M46 58q4 5 8 0"/>
      <path stroke="#fc7867" opacity=".68" stroke-width="4" d="M28 57h5m34 0h5"/>
      ${i===2?'<g stroke-width="2" fill="none"><circle cx="36" cy="51" r="9"/><circle cx="64" cy="51" r="9"/><path d="M45 51h10"/></g>':''}
    </g></svg>`;
}

export const shops = [
  ['Wawa','#c92935','#fff4dc','Wawa','wawa'],
  ['Starbucks','#00754a','#ebdfb9','STARBUCKS','starbucks'],
  ['Blind Tiger','#df521a','#fa9944','BLIND TIGER','tiger'],
  ['PERC Coffee','#221a5b','#ff99cc','PERC','perc'],
  ['Valor Coffee','#3e59a1','#d3e2f4','Valor','valor'],
  ['Buddy Brew Coffee','#25231e','#ded8cd','BUDDY BREW','buddy'],
  ['Mountaineer Coffee','#c45131','#ffefc8','Mountaineer','retro'],
  ['Foxtail Coffee Co.','#61402f','#e8bb83','FOXTAIL','foxtail'],
  ['Haggard Coffee Shop','#24202c','#44334c','HAGGARD','gothic'],
  ['Onyx Coffee Lab','#282628','#eee9df','ONYX','onyx'],
];

// Bundled copies of the two roasters' official web marks for offline play.
export function logoFor(theme) {
  return ['perc','valor','buddy','foxtail'].includes(theme) ? new URL('./brands/'+theme+'.png',import.meta.url).href : null;
}

export function shop(i) {
  const [,accent,wall,sign,theme] = shops[i];
  const logo = logoFor(theme);
  const isPerc = theme === 'perc';
  if (theme === 'retro') return mountaineer();
  if (theme === 'gothic') return haggard();
  const roof = [
    '<path fill="#f29b49" d="M20 36H155V46H20Z"/><path fill="#945d45" d="M29 30V17H46V30M128 32V14H136V32"/>',
    '<path fill="#4d6459" d="M24 38L35 19H135L148 38Z"/><circle fill="#f9e8c7" cx="86" cy="22" r="16"/><path fill="#257563" stroke="none" d="M86 10L89 18L99 19L91 25L94 34L86 28L78 34L81 25L73 19L83 18Z"/>',
    '<path fill="#ed7928" d="M18 38L43 8L55 17Q86 5 118 17L132 8L154 38Z"/><path fill="#25211d" d="M55 17L74 22L59 26ZM117 17L99 22L113 26ZM76 13L85 26L94 13Z"/>',
    null,
    null,
    null,
    null,
    null,
    null,
    '<path fill="#f7f1e3" d="M19 38V27L85 6L153 27V38Z"/><path fill="#c29c51" d="M74 23L85 12L96 23L85 34Z"/>'
  ];
  return `<svg class="shop" viewBox="0 0 174 118" stroke="#463344" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
    <ellipse fill="#62493440" stroke="none" cx="88" cy="106" rx="84" ry="10"/>
    <rect x="24" y="37" width="124" height="66" fill="${wall}" rx="3"/>${roof[i] ?? ""}
    <g fill="#41626c"><path d="M35 64H68V91H35ZM103 64H137V91H103ZM75 64H96V103H75Z"/></g>
    <path stroke="#92d7d2" stroke-width="4" d="M42 79l8-9M52 82l10-12M111 80l9-10m0 12l10-12"/>
    <path stroke="#ffd482" d="M81 84v5"/>
    ${logo ? `<rect x="13" y="9" width="148" height="49" rx="${isPerc?10:23}" fill="${isPerc?accent:'#ffffff'}"/>
      <image href="${logo}" x="37" y="${isPerc?'-6':'14'}" width="100" height="${isPerc?79:39}"/>
      <g fill="${isPerc?'#ffdd50':'#e94241'}" stroke="none">
        <path d="M30 22l3 8 6 2-6 3-3 8-3-8-6-3 6-2Z"/>
        <path d="M144 22l3 8 6 2-6 3-3 8-3-8-6-3 6-2Z"/>
      </g>` :
      `<rect x="19" y="35" width="134" height="22" rx="4" fill="${accent}"/>
      <text x="86" y="51" text-anchor="middle" stroke="none" font-family="Verdana,sans-serif" font-weight="900" font-size="14" letter-spacing="2" fill="#fff6d9">${sign}</text>`}
    ${i===0 ? '<path fill="#b87c49" d="M32 91H68V96H32Z"/><path fill="#dd5543" d="M9 105V72Q9 64 18 64H25Q32 64 32 72V105Z"/><path fill="#fff1cc" d="M14 71H27V83H14Z"/><path fill="none" d="M32 78Q39 75 39 89T46 86"/>' :
      Array.from({length:10},(_,j)=>`<path fill="${j%2?accent:'#fff2ce'}" d="M${21+j*13} 56h13v5q-6 10-13 0Z"/>`).join('')}
    <path fill="#579263" d="M131 102Q124 92 137 91Q135 77 147 82Q156 78 158 91Q171 90 164 102Z"/>
    <path fill="#fff4dc" d="M57 103H111V108H57Z"/></svg>`;
}

export function landscape() {
  return `<svg class="hills" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <circle cx="860" cy="194" r="103" fill="#ffe8a4"/>
    <path fill="#fff6d9" d="M84 140q12-25 53-18q21-56 68-16q42-15 63 34ZM883 93q25-39 71-26q19-51 62-16q53-4 70 42Z"/>
    <path fill="#87beb6" d="M0 225L138 106L285 245L410 167L603 299L799 133L962 277L1080 137L1200 199V420H0"/>
    <path fill="#f9f2d6" d="M92 145L138 106L199 164L142 143L129 158L122 141ZM741 182L799 133L857 184L805 168L786 187L780 169Z"/>
    <path fill="#599b91" d="M0 242Q240 156 599 342Q974 141 1200 235V420H0"/>
    <path fill="#87b77c" d="M0 302Q398 217 864 351Q1091 273 1200 278V420H0"/>
    <path fill="#bed68b" d="M0 325Q190 408 586 341Q987 280 1200 355V420H0"/>
  </svg>`;
}

// Original storefront illustrations for the two local stops.
function haggard() {
  return `<svg aria-hidden="true" class="shop" viewBox="0 0 174 118" stroke="#19151f" stroke-width="3" stroke-linejoin="round">
    <ellipse fill="#51334866" stroke="none" cx="88" cy="106" rx="85" ry="10"/>
    <path fill="#17151e" d="M16 104V29L29 9L43 29H65L87 4L109 29H131L145 9L158 29V104Z"/>
    <path fill="#44334c" d="M21 103V36H153V103Z"/>
    <path fill="#f2dfbc" stroke="none" d="M88 12a9 9 0 1 0 9 12a10 10 0 0 1-9-12"/>
    <path fill="#100f17" d="M10 33H164V57H10Z"/>
    <text x="87" y="51" text-anchor="middle" font-family="Georgia,serif" font-weight="bold" font-size="19" letter-spacing="3" fill="#f6edd6" stroke="none">HAGGARD</text>
    <path fill="#0e0d15" d="M69 104V78Q87 43 105 78V104M26 65H62V96H26ZM112 65H148V96H112Z"/>
    <g fill="#dfc5a1" stroke-width="1.5">
      <path d="M44 78Q26 63 31 79L37 81Q27 96 44 86Q61 96 51 81L57 79Q62 63 44 78Z"/>
      <path d="M44 89V77L39 72M44 77L49 72" stroke="#998092" fill="none"/>
      <path d="M122 75Q130 70 138 75L136 83L132 91H128L124 83Z"/>
      <path d="M122 75L117 72L115 67M138 75L143 72L145 67" stroke="#dfc5a1" fill="none"/>
      <circle cx="126" cy="80" r="2" fill="black"/><circle cx="134" cy="80" r="2" fill="black"/>
    </g>
    <path fill="#ab729b" d="M78 98V80L87 69L96 80V98Z"/>
    <path fill="#826988" d="M65 102H109V108H65Z"/>
    <path fill="#17151e" d="M2 104L10 68L20 104ZM152 104L164 65L173 104Z"/>
  </svg>`;
}

function mountaineer() {
  return `<svg aria-hidden="true" class="shop" viewBox="0 0 174 118" stroke="#43313a" stroke-width="3" stroke-linejoin="round">
    <ellipse fill="#79533344" stroke="none" cx="88" cy="106" rx="85" ry="10"/>
    <rect x="16" y="40" width="142" height="64" fill="#ffefc8" rx="9"/>
    <circle fill="#ffc456" cx="87" cy="35" r="32"/>
    <path fill="#ed7940" stroke="none" d="M57 30H117V40H57Z"/>
    <path fill="#287877" d="M29 44L65 15L84 34L104 10L143 44Z"/>
    <path fill="#feeac4" stroke="none" d="M49 30L65 18L76 30L65 26L61 30L58 26ZM90 30L104 13L124 31L107 24L102 30L99 25Z"/>
    <g stroke="none"><path fill="#fdb34b" d="M18 67H156V76H18Z"/><path fill="#ed723a" d="M18 76H156V84H18Z"/><path fill="#ad4636" d="M18 84H156V92H18Z"/></g>
    <rect x="6" y="39" width="162" height="25" rx="12" fill="#c45131"/>
    <text x="87" y="57" text-anchor="middle" fill="#fff0bf" stroke="none" font-family="Georgia,serif" font-style="italic" font-weight="900" font-size="20">Mountaineer</text>
    <path fill="#246761" d="M29 72H60V93H29ZM114 72H145V93H114ZM74 104V76Q87 62 100 76V104Z"/>
    <path stroke="#97d7c3" d="M36 87L46 77M45 87L55 77M121 87L131 77M130 87L140 77"/>
    <path fill="#f4b955" d="M67 103H107V108H67Z"/>
    <circle cx="92" cy="90" r="2" stroke="none" fill="#ffcf7c"/>
  </svg>`;
}
