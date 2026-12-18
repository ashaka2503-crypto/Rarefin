import { titleKey } from './titleKey.ts';
// A genre may be new. Its wording must still use safe, familiar vocabulary.
const language = new Set(
  `survival horror real time strategy visual novel multiplayer online battle arena shooter royale tower defense hack and slash shoot em up interactive fiction beat metroidvania sandbox rhythm tactical arcade space combat flight simulator simulation vehicle driving kart racing puzzle party platform action adventure roguelike roguelite dungeon crawler open world fighting fantasy role playing turn based side scrolling first third person multiplayer stealth science sports racing music massive city building construction management educational card collectible trading deck board point click text graphic run gun arcade pinball casual endless runner physics ball parkour superhero detective mystery exploration western spy military war history historical post apocalyptic zombie vampire comedy drama detective martial arts romance romantic thriller animated noir spaghetti neo road mockumentary documentary crime sport musical dark psychological family teen disaster monster heist biographical animation epic indie independent short stop motion live silent coming of age cult slasher black buddy opera classical blues flamenco samba grunge metal chamber jazz rock pop dance alternative hard heavy country soul electronic traditional folk gospel latin reggae funk rap hip hop house techno trance punk garage disco swing electric progressive experimental bluegrass dancehall ambient instrumental new wave contemporary breakbeat dub drum bass melodic death symphonic industrial synth power speed noise acid southern gothic hardcore fusion roots urban smooth psy psychedelic acoustic pop punk britpop surf dream shoegaze world uk celtic gospel alternative band big deep funk jazz funk country western lo fi french pop synthpop eurodance chanson swing boogie swing new age ska vocal rhythm blues orchestra pop rock baroque trap mainstream trap music acoustic guitar piano solo post hardcore`.split(
    ' ',
  ),
);
export const domains = ['games', 'movies', 'bands', 'cartoons'] as const;
export type Domain = (typeof domains)[number];
export type Genre = { domain: Domain; genre: string; name: string; rows: [string, string][] };
export const genreId = (g: Pick<Genre, 'domain' | 'genre'>) => 'auto/' + g.domain + '/' + g.genre;
export function genreName(domain: Domain, label: string) {
  const name = label
    .trim()
    .replace(
      domain === 'movies' || domain === 'cartoons'
        ? / (film|movie)$/i
        : domain === 'games'
          ? / (video game|game)$/i
          : /$^/,
      '',
    );
  if (!/^[a-z][a-z -]{1,30}[a-z]$/i.test(name) || /[- ]{2}/.test(name)) return;
  const words = name.toLowerCase().split(/[ -]/);
  if (words.length > 5 || words.some((w) => !language.has(w)) || new Set(words).size !== words.length)
    return;
  return name;
}
export const minimumGenre = 24;
export function parseGenres(raw: string) {
  if (raw.length > 900000) throw Error('Oversized genre file');
  const { version, data } = JSON.parse(raw);
  if (version !== 1 || !Array.isArray(data) || !data.length || data.length > 240)
    throw Error('Unexpected genre file');
  const seen = new Set<string>();
  for (const g of data) {
    if (
      !g ||
      !domains.includes(g.domain) ||
      typeof g.genre !== 'string' ||
      !/^Q[1-9]\d{0,10}$/.test(g.genre) ||
      typeof g.name !== 'string' ||
      genreName(g.domain, g.name) !== g.name ||
      !Array.isArray(g.rows) ||
      g.rows.length < minimumGenre ||
      g.rows.length > 400
    )
      throw Error('Invalid genre');
    for (const key of [genreId(g), g.domain + '/' + g.name.toLowerCase()]) {
      if (seen.has(key)) throw Error('Repeated genre');
      seen.add(key);
    }
    const ids = new Set(),
      names = new Set();
    for (const row of g.rows) {
      if (
        !Array.isArray(row) ||
        row.length !== 2 ||
        typeof row[0] !== 'string' ||
        !/^Q[1-9]\d{0,10}$/.test(row[0]) ||
        typeof row[1] !== 'string' ||
        row[1].length < 3 ||
        row[1].length > 80 ||
        /[\p{Cc}\p{Cf}<>_|\u2028\u2029]/u.test(row[1]) ||
        ids.has(row[0]) ||
        titleKey(row[1]).length < 3 ||
        names.has(titleKey(row[1]))
      )
        throw Error('Invalid genre member');
      ids.add(row[0]);
      names.add(titleKey(row[1]));
    }
  }
  return data as Genre[];
}
