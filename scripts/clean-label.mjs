export const clean = (s) =>
  typeof s === 'string' &&
  s.trim() === s &&
  s.length <= 80 &&
  /[\p{L}\d]/u.test(s) &&
  !/^(Q\d+|list of .+|category:.+|unknown|undefined)$|[\p{Cc}\p{Cf}<>_]|\b(?:fuck\w*|shit|nigg\w*|pussy|porn\w*|hentai|bitch\w*|sex|rape|dick|cock|cunt|asshole|nude)\b/iu.test(
    s,
  );
