// Direct classes (P31) or human occupations (P106). Require a matching article introduction too.
const subjects = {
  technology: [
    ['languages', 'Q9143', /\bprogramming language\b/i],
    ['airports', 'Q1248784', /\bairport\b/i],
    ['ships', 'Q11446', /\b(ship|liner|vessel)\b/i],
    ['probes', 'Q26529', /\b(spacecraft|space probe|orbiter)\b/i],
    ['airlines', 'Q46970', /\bairline\b/i],
  ],
  food: [
    ['cheeses', 'Q10943', /\bcheese\b/i],
    ['cakes', 'Q13276', /\b(cake|torte|gateau|gâteau)\b/i],
    ['sauces', 'Q178359', /\bsauce\b/i],
    ['sandwich', 'Q28803', /\bsandwich\b/i],
    ['restaurants', 'Q11707', /\brestaurant\b/i],
  ],
  nature: [
    ['dogs', 'Q39367', /\bbreed\b/i],
    ['horseBreeds', 'Q1160573', /\b(horse|pony)\b/i],
    ['zoos', 'Q43501', /\b(zoo|zoological park)\b/i],
    ['mountainsides', 'Q46831', /\bmountain range\b/i],
    ['nationalParks', 'Q46169', /\bnational park\b/i],
  ],
  culture: [
    ['novels', 'Q8261', /\bnovel\b/i],
    ['folklore', 'Q699', /\bfairy tale\b/i],
    ['comics', 'Q838795', /\bcomic strip\b/i],
    ['chess', 'Q103632', /\bchess opening\b/i],
    ['coasters', 'Q204832', /\broller coaster\b/i],
    ['battles', 'Q178561', /\bbattle\b/i],
    ['newspapers', 'Q11032', /\bnewspaper\b/i],
  ],
};
const occupations = {
  science: [
    ['mathematicians', 'Q170790', /\bmathematician\b/i],
    ['inventors', 'Q205375', /\binventor\b/i],
    ['biologists', 'Q864503', /\bbiologist\b/i],
    ['engineers', 'Q81096', /\bengineer\b/i],
  ],
  sports: [
    ['baseball', 'Q10871364', /\bbaseball\b/i],
    ['tennis', 'Q10833314', /\btennis\b/i],
    ['boxing', 'Q11338576', /\bboxer\b/i],
    ['swimmers', 'Q10843402', /\bswimmer\b/i],
    ['basketball', 'Q3665646', /\bbasketball\b/i],
    ['sprint', 'Q4009406', /\bsprinter\b/i],
  ],
  arts: [
    ['architects', 'Q42973', /\barchitect\b/i],
    ['designers', 'Q3501317', /\bfashion designer\b/i],
    ['thinkers', 'Q4964182', /\bphilosopher\b/i],
    ['drummers', 'Q386854', /\bdrummer\b/i],
    ['pianists', 'Q486748', /\bpianist\b/i],
  ],
};
export const fields = new Map();
for (const groups of [subjects, occupations])
  for (const [group, list] of Object.entries(groups))
    for (const [key, qid, rule] of list) {
      const person = groups === occupations;
      const relation =
        key === 'novels'
          ? 'wdt:P31 wd:Q7725634; wdt:P136/wdt:P279*'
          : person
            ? 'wdt:P31 wd:Q5; wdt:P106'
            : group === 'food' || key === 'dogs' || key === 'horseBreeds'
              ? '(wdt:P31|wdt:P279)'
              : 'wdt:P31';
      fields.set(key, { group, person, rule, pattern: relation + ' wd:' + qid });
    }
