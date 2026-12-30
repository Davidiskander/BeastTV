(function (global) {
  const MIN_TITLES = 2;
  const QUALITY_RE =
    /\b(4k|uhd|fhd|hd|sd|hdr|hevc|h265|h264|x264|x265|bluray|webrip|web-dl|dvdrip|cam|hdcam)\b/g;

  let knownTitleCores = null;

  function fold(value) {
    let s = String(value || '');
    if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    s = s.toLowerCase();
    s = s.replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
    return s;
  }

  function stripPrefix(value) {
    return String(value || '').replace(/^\s*[A-Za-z]{2,5}\s*[|:/\-–]\s*/, '');
  }

  function baseFold(value) {
    let s = fold(stripPrefix(value));
    s = s.replace(QUALITY_RE, ' ');
    return s.replace(/\s+/g, ' ').trim();
  }

  function titleCoreSet() {
    if (knownTitleCores) return knownTitleCores;
    knownTitleCores = Object.create(null);
    COLLECTIONS.forEach(function (collection) {
      (collection.films || []).forEach(function (entry) {
        [entry.name].concat(entry.aliases || []).forEach(function (name) {
          const key = baseFold(name);
          if (key) knownTitleCores[key] = true;
        });
      });
    });
    return knownTitleCores;
  }

  function yearFrom(value) {
    const raw = stripPrefix(value);
    const paren = String(raw).match(/[\(\[]\s*((?:19|20)\d{2})\s*[\)\]]/);
    if (paren) return Number(paren[1]);
    const base = baseFold(value);
    const trail = base.match(/^(.*\S)\s((?:19|20)\d{2})$/);
    if (!trail) return 0;
    if (titleCoreSet()[base]) return 0;
    return Number(trail[2]);
  }

  function coreName(value) {
    let s = baseFold(value);
    const year = yearFrom(value);
    if (year) s = s.replace(new RegExp('\\b' + year + '\\b'), ' ');
    return s.replace(/\s+/g, ' ').trim();
  }

  function qualityScore(name) {
    const n = fold(name);
    if (/\b(4k|uhd)\b/.test(n)) return 3;
    if (/\b(fhd|1080p?)\b/.test(n)) return 2;
    if (/\bhd\b/.test(n)) return 1;
    return 0;
  }

  function betterStream(current, candidate) {
    if (!current) return candidate;
    const ratingDelta = (candidate.rating || 0) - (current.rating || 0);
    if (ratingDelta > 0) return candidate;
    if (ratingDelta < 0) return current;
    if (qualityScore(candidate.name) > qualityScore(current.name)) return candidate;
    return current;
  }

  function entryKeys(entry) {
    const seen = Object.create(null);
    const keys = [];
    const names = [entry.name].concat(entry.aliases || []);
    names.forEach(function (name) {
      const key = coreName(name);
      if (!key || seen[key]) return;
      seen[key] = true;
      keys.push(key);
    });
    return keys;
  }

  function indexCatalog(streams) {
    const byCore = Object.create(null);
    (streams || []).forEach(function (stream) {
      if (!stream || stream.kind && stream.kind !== 'vod') return;
      const core = coreName(stream.name);
      if (!core) return;
      if (!byCore[core]) byCore[core] = [];
      byCore[core].push(stream);
    });
    return byCore;
  }

  function yearOk(stream, entry) {
    const streamYear = yearFrom(stream && stream.name);
    if (entry.yearRequired && !streamYear) return false;
    if (!streamYear) return true;
    const years = entry.years && entry.years.length ? entry.years : entry.year ? [entry.year] : [];
    if (!years.length) return true;
    return years.indexOf(streamYear) !== -1;
  }

  function matchEntry(entry, byCore) {
    const keys = entryKeys(entry);
    let best = null;
    keys.forEach(function (key) {
      const hits = byCore[key] || [];
      hits.forEach(function (stream) {
        if (!yearOk(stream, entry)) return;
        best = betterStream(best, stream);
      });
    });
    return best;
  }

  function film(name, year, aliases, extra) {
    const entry = { name: name, year: year, aliases: aliases || [] };
    if (extra && extra.yearRequired) entry.yearRequired = true;
    return entry;
  }

  const COLLECTIONS = [
    {
      id: 'marvel',
      title: 'Marvel',
      films: [
        film('Captain America: The First Avenger', 2011, [
          'Captain America The First Avenger',
          'The First Avenger',
        ]),
        film('Captain Marvel', 2019),
        film('Iron Man', 2008),
        film('Iron Man 2', 2010, ['Iron Man II']),
        film('The Incredible Hulk', 2008, ['Incredible Hulk']),
        film('Thor', 2011),
        film('The Avengers', 2012, ['Avengers', 'Marvels The Avengers', "Marvel's The Avengers", 'Avengers Assemble'], {
          yearRequired: true,
        }),
        film('Thor: The Dark World', 2013, ['Thor The Dark World']),
        film('Iron Man 3', 2013, ['Iron Man Three', 'Iron Man III']),
        film('Captain America: The Winter Soldier', 2014, [
          'Captain America The Winter Soldier',
          'The Winter Soldier',
        ]),
        film('Guardians of the Galaxy', 2014),
        film('Guardians of the Galaxy Vol. 2', 2017, [
          'Guardians of the Galaxy Vol 2',
          'Guardians of the Galaxy Volume 2',
          'Guardians of the Galaxy 2',
        ]),
        film('Avengers: Age of Ultron', 2015, ['Avengers Age of Ultron', 'Age of Ultron']),
        film('Ant-Man', 2015, ['Ant Man']),
        film('Captain America: Civil War', 2016, ['Captain America Civil War']),
        film('Black Widow', 2021),
        film('Black Panther', 2018),
        film('Spider-Man: Homecoming', 2017, ['Spider Man Homecoming', 'Spider-Man Homecoming']),
        film('Doctor Strange', 2016),
        film('Thor: Ragnarok', 2017, ['Thor Ragnarok', 'Thor Ragnarök']),
        film('Ant-Man and the Wasp', 2018, ['Ant Man and the Wasp', 'Ant-Man & The Wasp']),
        film('Avengers: Infinity War', 2018, ['Avengers Infinity War', 'Infinity War']),
        film('Avengers: Endgame', 2019, ['Avengers Endgame', 'Endgame']),
        film('Shang-Chi and the Legend of the Ten Rings', 2021, [
          'Shang Chi and the Legend of the Ten Rings',
          'Shang-Chi',
          'Shang Chi',
        ]),
        film('Spider-Man: Far From Home', 2019, ['Spider Man Far From Home', 'Spider-Man Far From Home']),
        film('Eternals', 2021),
        film('Spider-Man: No Way Home', 2021, ['Spider Man No Way Home', 'Spider-Man No Way Home']),
        film('Doctor Strange in the Multiverse of Madness', 2022, [
          'Doctor Strange Multiverse of Madness',
          'Multiverse of Madness',
        ]),
        film('Thor: Love and Thunder', 2022, ['Thor Love and Thunder']),
        film('Black Panther: Wakanda Forever', 2022, [
          'Black Panther Wakanda Forever',
          'Wakanda Forever',
        ]),
        film('Ant-Man and the Wasp: Quantumania', 2023, [
          'Ant-Man and the Wasp Quantumania',
          'Ant Man and the Wasp Quantumania',
          'Quantumania',
        ]),
        film('Guardians of the Galaxy Vol. 3', 2023, [
          'Guardians of the Galaxy Vol 3',
          'Guardians of the Galaxy Volume 3',
          'Guardians of the Galaxy 3',
        ]),
        film('The Marvels', 2023, ['Marvels']),
        film('Deadpool & Wolverine', 2024, ['Deadpool and Wolverine', 'Deadpool Wolverine']),
        film('Captain America: Brave New World', 2025, [
          'Captain America Brave New World',
          'Brave New World',
        ]),
        film('Thunderbolts*', 2025, ['Thunderbolts', 'Thunderbolts*']),
        film('Spider-Man: Brand New Day', 2026, ['Spider Man Brand New Day', 'Spider-Man Brand New Day']),
        film('The Fantastic Four: First Steps', 2025, [
          'Fantastic Four First Steps',
          'The Fantastic Four First Steps',
        ]),
        film('Avengers: Doomsday', 2026, ['Avengers Doomsday']),
      ],
    },
    {
      id: 'star-wars',
      title: 'Star Wars',
      films: [
        film('Star Wars: Episode I - The Phantom Menace', 1999, [
          'Star Wars Episode I The Phantom Menace',
          'Star Wars The Phantom Menace',
          'The Phantom Menace',
          'Phantom Menace',
        ]),
        film('Star Wars: Episode II - Attack of the Clones', 2002, [
          'Star Wars Episode II Attack of the Clones',
          'Star Wars Attack of the Clones',
          'Attack of the Clones',
        ]),
        film('Star Wars: Episode III - Revenge of the Sith', 2005, [
          'Star Wars Episode III Revenge of the Sith',
          'Star Wars Revenge of the Sith',
          'Revenge of the Sith',
        ]),
        film('Star Wars: The Clone Wars', 2008, ['Star Wars The Clone Wars', 'The Clone Wars']),
        film('Solo: A Star Wars Story', 2018, ['Solo A Star Wars Story', 'Solo Star Wars']),
        film('Rogue One: A Star Wars Story', 2016, ['Rogue One A Star Wars Story', 'Rogue One']),
        film('Star Wars: Episode IV - A New Hope', 1977, [
          'Star Wars Episode IV A New Hope',
          'Star Wars A New Hope',
          'A New Hope',
          'Star Wars',
        ], { yearRequired: true }),
        film('Star Wars: Episode V - The Empire Strikes Back', 1980, [
          'Star Wars Episode V The Empire Strikes Back',
          'Star Wars The Empire Strikes Back',
          'The Empire Strikes Back',
          'Empire Strikes Back',
        ]),
        film('Star Wars: Episode VI - Return of the Jedi', 1983, [
          'Star Wars Episode VI Return of the Jedi',
          'Star Wars Return of the Jedi',
          'Return of the Jedi',
        ]),
        film('Star Wars: The Mandalorian and Grogu', 2026, [
          'The Mandalorian and Grogu',
          'Mandalorian and Grogu',
        ]),
        film('Star Wars: Episode VII - The Force Awakens', 2015, [
          'Star Wars Episode VII The Force Awakens',
          'Star Wars The Force Awakens',
          'The Force Awakens',
        ]),
        film('Star Wars: Episode VIII - The Last Jedi', 2017, [
          'Star Wars Episode VIII The Last Jedi',
          'Star Wars The Last Jedi',
          'The Last Jedi',
        ]),
        film('Star Wars: Episode IX - The Rise of Skywalker', 2019, [
          'Star Wars Episode IX The Rise of Skywalker',
          'Star Wars The Rise of Skywalker',
          'The Rise of Skywalker',
        ]),
      ],
    },
    {
      id: 'harry-potter',
      title: 'Harry Potter',
      films: [
        film('Fantastic Beasts and Where to Find Them', 2016, [
          'Fantastic Beasts',
          'Fantastic Beasts Where to Find Them',
        ]),
        film('Fantastic Beasts: The Crimes of Grindelwald', 2018, [
          'Fantastic Beasts The Crimes of Grindelwald',
          'The Crimes of Grindelwald',
          'Crimes of Grindelwald',
        ]),
        film('Fantastic Beasts: The Secrets of Dumbledore', 2022, [
          'Fantastic Beasts The Secrets of Dumbledore',
          'The Secrets of Dumbledore',
          'Secrets of Dumbledore',
        ]),
        film("Harry Potter and the Sorcerer's Stone", 2001, [
          "Harry Potter and the Philosopher's Stone",
          'Harry Potter and the Sorcerers Stone',
          'Harry Potter and the Philosophers Stone',
          'Harry Potter 1',
        ]),
        film('Harry Potter and the Chamber of Secrets', 2002, ['Harry Potter 2']),
        film('Harry Potter and the Prisoner of Azkaban', 2004, ['Harry Potter 3']),
        film('Harry Potter and the Goblet of Fire', 2005, ['Harry Potter 4']),
        film('Harry Potter and the Order of the Phoenix', 2007, ['Harry Potter 5']),
        film('Harry Potter and the Half-Blood Prince', 2009, [
          'Harry Potter and the Half Blood Prince',
          'Harry Potter 6',
        ]),
        film('Harry Potter and the Deathly Hallows: Part 1', 2010, [
          'Harry Potter and the Deathly Hallows Part 1',
          'Deathly Hallows Part 1',
          'Harry Potter 7 Part 1',
        ]),
        film('Harry Potter and the Deathly Hallows: Part 2', 2011, [
          'Harry Potter and the Deathly Hallows Part 2',
          'Deathly Hallows Part 2',
          'Harry Potter 7 Part 2',
        ]),
      ],
    },
    {
      id: 'lotr',
      title: 'Lord of the Rings',
      films: [
        film('The Lord of the Rings: The War of the Rohirrim', 2024, [
          'Lord of the Rings The War of the Rohirrim',
          'The War of the Rohirrim',
          'War of the Rohirrim',
        ]),
        film('The Hobbit: An Unexpected Journey', 2012, [
          'The Hobbit An Unexpected Journey',
          'Hobbit An Unexpected Journey',
          'An Unexpected Journey',
        ]),
        film('The Hobbit: The Desolation of Smaug', 2013, [
          'The Hobbit The Desolation of Smaug',
          'Hobbit The Desolation of Smaug',
          'The Desolation of Smaug',
        ]),
        film('The Hobbit: The Battle of the Five Armies', 2014, [
          'The Hobbit The Battle of the Five Armies',
          'Hobbit The Battle of the Five Armies',
          'The Battle of the Five Armies',
        ]),
        film('The Lord of the Rings: The Fellowship of the Ring', 2001, [
          'Lord of the Rings The Fellowship of the Ring',
          'The Fellowship of the Ring',
          'Fellowship of the Ring',
        ]),
        film('The Lord of the Rings: The Two Towers', 2002, [
          'Lord of the Rings The Two Towers',
          'The Two Towers',
        ]),
        film('The Lord of the Rings: The Return of the King', 2003, [
          'Lord of the Rings The Return of the King',
          'The Return of the King',
        ]),
      ],
    },
    {
      id: 'dc',
      title: 'DC',
      films: [
        film('Man of Steel', 2013),
        film('Batman v Superman: Dawn of Justice', 2016, [
          'Batman v Superman Dawn of Justice',
          'Batman vs Superman Dawn of Justice',
          'Batman v Superman',
          'Batman vs Superman',
        ]),
        film('Suicide Squad', 2016),
        film('Wonder Woman', 2017),
        (function () {
          const entry = film('Justice League', 2017, [
            "Zack Snyder's Justice League",
            'Zack Snyders Justice League',
            'Justice League Snyder Cut',
            'Justice League: The Snyder Cut',
          ]);
          entry.years = [2017, 2021];
          return entry;
        })(),
        film('Aquaman', 2018),
        film('Shazam!', 2019, ['Shazam']),
        film('Birds of Prey', 2020, [
          'Birds of Prey and the Fantabulous Emancipation of One Harley Quinn',
          'Birds of Prey Harley Quinn',
        ]),
        film('Wonder Woman 1984', 2020, ['Wonder Woman Nineteen Eighty Four']),
        film('The Suicide Squad', 2021, ['Suicide Squad 2']),
        film('Black Adam', 2022),
        film('Shazam! Fury of the Gods', 2023, ['Shazam Fury of the Gods', 'Shazam 2']),
        film('The Flash', 2023),
        film('Blue Beetle', 2023),
        film('Aquaman and the Lost Kingdom', 2023, ['Aquaman 2', 'Aquaman The Lost Kingdom']),
        film('Superman', 2025, [], { yearRequired: true }),
        film('Supergirl', 2026, ['Supergirl Woman of Tomorrow'], { yearRequired: true }),
        film('Clayface', 2026),
      ],
    },
    {
      id: 'fast-furious',
      title: 'Fast & Furious',
      films: [
        film('The Fast and the Furious', 2001, [
          'Fast and the Furious',
          'Fast & Furious',
          'The Fast and Furious',
        ], { yearRequired: true }),
        film('2 Fast 2 Furious', 2003, ['Two Fast Two Furious', '2 Fast 2 Furious 2']),
        film('Fast & Furious', 2009, [
          'Fast and Furious',
          'Fast & Furious 4',
          'Fast and Furious 4',
          'Fast Furious',
        ], { yearRequired: true }),
        film('Fast Five', 2011, ['Fast and Furious 5', 'Fast & Furious 5', 'Fast Five 5']),
        film('Fast & Furious 6', 2013, ['Fast and Furious 6', 'Furious 6']),
        film('The Fast and the Furious: Tokyo Drift', 2006, [
          'The Fast and the Furious Tokyo Drift',
          'The Fast and the Furious Tokyo Drift 3',
          'Fast and Furious Tokyo Drift',
          'Fast and Furious Tokyo Drift 3',
          'Tokyo Drift',
        ]),
        film('Furious 7', 2015, ['Fast and Furious 7', 'Fast & Furious 7', 'Fast Seven']),
        film('The Fate of the Furious', 2017, [
          'Fate of the Furious',
          'Fast and Furious 8',
          'Fast & Furious 8',
          'Furious 8',
        ]),
        film('Fast & Furious Presents: Hobbs & Shaw', 2019, [
          'Hobbs and Shaw',
          'Hobbs & Shaw',
          'Fast and Furious Hobbs and Shaw',
        ]),
        film('F9', 2021, ['F9 The Fast Saga', 'Fast and Furious 9', 'Fast & Furious 9', 'Fast 9']),
        film('Fast X', 2023, ['Fast and Furious 10', 'Fast & Furious 10', 'Fast Ten']),
      ],
    },
    {
      id: 'jurassic',
      title: 'Jurassic Park',
      films: [
        film('Jurassic Park', 1993),
        film('The Lost World: Jurassic Park', 1997, [
          'The Lost World Jurassic Park',
          'Lost World Jurassic Park',
        ]),
        film('Jurassic Park III', 2001, ['Jurassic Park 3', 'Jurassic Park Three']),
        film('Jurassic World', 2015),
        film('Jurassic World: Fallen Kingdom', 2018, [
          'Jurassic World Fallen Kingdom',
          'Fallen Kingdom',
        ]),
        film('Jurassic World Dominion', 2022, ['Jurassic World: Dominion']),
        film('Jurassic World Rebirth', 2025, ['Jurassic World: Rebirth']),
      ],
    },
  ];

  function matchCollection(collection, catalog) {
    const streams = (catalog && catalog.streams) || [];
    const byCore = indexCatalog(streams);
    const used = Object.create(null);
    const items = [];
    (collection.films || []).forEach(function (entry) {
      const hit = matchEntry(entry, byCore);
      if (!hit) return;
      const key = String(hit.id);
      if (used[key]) return;
      used[key] = true;
      items.push(hit);
    });
    return items;
  }

  function rowsForCatalog(catalog) {
    if (!catalog || !catalog.streams || !catalog.streams.length) return [];
    const rows = [];
    COLLECTIONS.forEach(function (collection) {
      const items = matchCollection(collection, catalog);
      if (items.length < MIN_TITLES) return;
      rows.push({
        id: 'collection_' + collection.id,
        title: collection.title,
        style: 'portrait',
        items: items,
      });
    });
    return rows;
  }

  global.CinemaCollections = {
    MIN_TITLES: MIN_TITLES,
    COLLECTIONS: COLLECTIONS,
    coreName: coreName,
    yearFrom: yearFrom,
    matchCollection: matchCollection,
    rowsForCatalog: rowsForCatalog,
  };
})(typeof window !== 'undefined' ? window : globalThis);
