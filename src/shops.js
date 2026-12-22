// Shared by the map, level preview, and 3D café. Campaign order matches levels.js.
// A null surface lets the shader draw a custom counter pattern.
const brand = file => new URL('./brands/' + file, import.meta.url).href;

export const shops = [
  {
    name: 'Wawa', theme: 'wawa', sign: 'Wawa',
    accent: '#c92935', wall: '#fff4dc', enamel: '#c92935',
    surface: '#e7d6b7', bag: '#bb252d', ink: '#ffcb45',
    origin: 'FRESH BREW', symbol: 'gas',
  },
  {
    name: 'Starbucks', theme: 'starbucks', sign: 'STARBUCKS',
    accent: '#00754a', wall: '#ebdfb9', enamel: '#00754a',
    surface: '#b99166', bag: '#174737', ink: '#e8ce92',
    origin: 'PIKE PLACE', symbol: 'star',
  },
  {
    name: 'Blind Tiger', theme: 'tiger', sign: 'BLIND TIGER',
    accent: '#df521a', wall: '#fa9944', enamel: '#fd661b',
    surface: '#85513a', bag: '#272227', ink: '#fd661b',
    origin: 'YBOR CITY', symbol: 'tiger',
  },
  {
    name: 'PERC Coffee', theme: 'perc', sign: 'PERC', logo: brand('perc.png'),
    accent: '#221a5b', wall: '#ff99cc', enamel: '#ff99cc',
    surface: '#ffa9d1', bag: '#221a5b', ink: '#ff99cc',
    origin: 'SAVANNAH', symbol: 'bolt',
  },
  {
    name: 'Valor Coffee', theme: 'valor', sign: 'Valor', logo: brand('valor.png'),
    accent: '#3e59a1', wall: '#d3e2f4', enamel: '#3e59a1',
    surface: '#cedbf2', bag: '#fffdf3', ink: '#3e59a1',
    origin: 'ALPHARETTA', symbol: 'wave',
  },
  {
    name: 'Buddy Brew Coffee', theme: 'buddy', sign: 'BUDDY BREW', logo: brand('buddy.png'),
    accent: '#25231e', wall: '#ded8cd', enamel: '#919da9',
    surface: '#d2c4ab', bag: '#f6f3eb', ink: '#25231e',
    origin: 'TAMPA', symbol: 'paw',
  },
  {
    name: 'Mountaineer Coffee', theme: 'retro', sign: 'Mountaineer', logo: brand('mountaineer.svg'),
    accent: '#d34f34', wall: '#e7e4d1', enamel: '#17495f',
    surface: null, bag: '#e7e4d1', ink: '#892617',
    origin: 'BROOKSVILLE • 194 FT', symbol: 'peaks',
  },
  {
    name: 'Foxtail Coffee Co.', theme: 'foxtail', sign: 'FOXTAIL', logo: brand('foxtail.png'),
    accent: '#61402f', wall: '#e8bb83', enamel: '#e8bb83',
    surface: '#ab7551', bag: '#f6e5c7', ink: '#39251f',
    origin: 'WINTER PARK', symbol: 'tail',
  },
  {
    name: 'Haggard Coffee Shop', theme: 'gothic', sign: 'HAGGARD',
    accent: '#24202c', wall: '#44334c', enamel: '#000000',
    surface: null, bag: '#15131b', ink: '#eadac2',
    origin: 'COFFEE & ODDITIES', symbol: 'skull',
  },
  {
    name: 'Onyx Coffee Lab', theme: 'onyx', sign: 'ONYX',
    accent: '#282628', wall: '#eee9df', enamel: '#af8e38',
    surface: '#e9e7de', bag: '#272425', ink: '#dcb96e',
    origin: 'ROGERS HQ', symbol: 'gem',
  },
];

const freePour = {
  name: 'Latte Art Throwdown', theme: 'lab', sign: 'THROWDOWN',
  accent: '#236658', wall: '#fff4d9', enamel: '#000000',
  surface: '#daa878', bag: '#226a60', ink: '#fff4d9',
  origin: 'HOUSE BLEND', symbol: 'star',
};

export function shopFor(level) {
  return level.scored ? shops[level.number - 1] : freePour;
}
