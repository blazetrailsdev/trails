import { Author } from "../app/models/author.ts";
import { Genre } from "../app/models/genre.ts";
import { Tag } from "../app/models/tag.ts";
import { Reader } from "../app/models/reader.ts";
import { Book } from "../app/models/book.ts";

type Entry = [
  title: string,
  year: number,
  gutenberg: number,
  genre: string,
  tags: string[],
  blurb: string,
];

const catalog: [author: string, born: number, died: number, books: Entry[]][] = [
  [
    "Jane Austen",
    1775,
    1817,
    [
      [
        "Pride and Prejudice",
        1813,
        1342,
        "Romance",
        ["regency", "marriage plot", "wit"],
        "Elizabeth Bennet trades barbs with the proud Mr. Darcy while her mother schemes to marry off five daughters.",
      ],
      [
        "Emma",
        1815,
        158,
        "Romance",
        ["regency", "matchmaking", "wit"],
        "A clever, comfortable young woman meddles in her neighbours' love lives and misreads her own.",
      ],
      [
        "Sense and Sensibility",
        1811,
        161,
        "Romance",
        ["regency", "sisters"],
        "The Dashwood sisters, one prudent and one passionate, weather reduced fortunes and broken hearts.",
      ],
    ],
  ],
  [
    "Mary Shelley",
    1797,
    1851,
    [
      [
        "Frankenstein",
        1818,
        84,
        "Gothic",
        ["monsters", "science", "19th century"],
        "A young scientist builds a living creature and flees from what he has made.",
      ],
    ],
  ],
  [
    "Bram Stoker",
    1847,
    1912,
    [
      [
        "Dracula",
        1897,
        345,
        "Gothic",
        ["monsters", "epistolary", "victorian"],
        "Letters and diaries track a Transylvanian count's arrival in England.",
      ],
    ],
  ],
  [
    "Charlotte Brontë",
    1816,
    1855,
    [
      [
        "Jane Eyre",
        1847,
        1260,
        "Gothic",
        ["victorian", "coming of age"],
        "An orphaned governess finds love and a terrible secret at Thornfield Hall.",
      ],
    ],
  ],
  [
    "Emily Brontë",
    1818,
    1848,
    [
      [
        "Wuthering Heights",
        1847,
        768,
        "Gothic",
        ["victorian", "moors", "revenge"],
        "Heathcliff's love for Catherine curdles into revenge across two generations.",
      ],
    ],
  ],
  [
    "Charles Dickens",
    1812,
    1870,
    [
      [
        "Great Expectations",
        1861,
        1400,
        "Literary Fiction",
        ["victorian", "coming of age"],
        "The orphan Pip comes into money from a mysterious benefactor.",
      ],
      [
        "A Tale of Two Cities",
        1859,
        98,
        "Historical Fiction",
        ["french revolution", "victorian"],
        "London and Paris on the eve of revolution, and a sacrifice at the guillotine.",
      ],
      [
        "A Christmas Carol",
        1843,
        46,
        "Literary Fiction",
        ["ghosts", "victorian", "short"],
        "Three spirits visit the miser Ebenezer Scrooge on Christmas Eve.",
      ],
    ],
  ],
  [
    "Herman Melville",
    1819,
    1891,
    [
      [
        "Moby-Dick; or, The Whale",
        1851,
        2701,
        "Adventure",
        ["seafaring", "obsession"],
        "Captain Ahab hunts the white whale that took his leg.",
      ],
    ],
  ],
  [
    "Robert Louis Stevenson",
    1850,
    1894,
    [
      [
        "Treasure Island",
        1883,
        120,
        "Adventure",
        ["seafaring", "pirates", "coming of age"],
        "Young Jim Hawkins sails for buried treasure with the one-legged Long John Silver.",
      ],
      [
        "The Strange Case of Dr Jekyll and Mr Hyde",
        1886,
        43,
        "Gothic",
        ["monsters", "victorian", "short"],
        "A London lawyer investigates the link between a respected doctor and a brutal stranger.",
      ],
    ],
  ],
  [
    "Arthur Conan Doyle",
    1859,
    1930,
    [
      [
        "The Adventures of Sherlock Holmes",
        1892,
        1661,
        "Mystery",
        ["detectives", "victorian", "short stories"],
        "Twelve cases for the consulting detective of Baker Street.",
      ],
      [
        "The Hound of the Baskervilles",
        1902,
        2852,
        "Mystery",
        ["detectives", "moors"],
        "A spectral hound haunts the Baskerville family on Dartmoor.",
      ],
    ],
  ],
  [
    "H. G. Wells",
    1866,
    1946,
    [
      [
        "The Time Machine",
        1895,
        35,
        "Science Fiction",
        ["time travel", "short"],
        "A Victorian inventor travels to the year 802,701.",
      ],
      [
        "The War of the Worlds",
        1898,
        36,
        "Science Fiction",
        ["aliens", "victorian"],
        "Martian cylinders land in Surrey, and England falls.",
      ],
    ],
  ],
  [
    "Jules Verne",
    1828,
    1905,
    [
      [
        "Twenty Thousand Leagues under the Sea",
        1870,
        164,
        "Science Fiction",
        ["seafaring", "voyages"],
        "Captain Nemo's submarine Nautilus roams the world's oceans.",
      ],
      [
        "Around the World in Eighty Days",
        1872,
        103,
        "Adventure",
        ["voyages", "wagers"],
        "Phileas Fogg bets his fortune that he can circle the globe in eighty days.",
      ],
    ],
  ],
  [
    "Lewis Carroll",
    1832,
    1898,
    [
      [
        "Alice's Adventures in Wonderland",
        1865,
        11,
        "Children's",
        ["fantasy", "nonsense"],
        "Alice follows a white rabbit down a hole into a world of nonsense.",
      ],
    ],
  ],
  [
    "L. Frank Baum",
    1856,
    1919,
    [
      [
        "The Wonderful Wizard of Oz",
        1900,
        55,
        "Children's",
        ["fantasy", "voyages"],
        "A Kansas cyclone carries Dorothy to the land of Oz.",
      ],
    ],
  ],
  [
    "Mark Twain",
    1835,
    1910,
    [
      [
        "Adventures of Huckleberry Finn",
        1884,
        76,
        "Adventure",
        ["river", "coming of age", "satire"],
        "Huck and the runaway Jim raft down the Mississippi.",
      ],
      [
        "The Adventures of Tom Sawyer",
        1876,
        74,
        "Children's",
        ["river", "coming of age"],
        "A boy's summers of mischief in a Missouri river town.",
      ],
    ],
  ],
  [
    "Oscar Wilde",
    1854,
    1900,
    [
      [
        "The Picture of Dorian Gray",
        1890,
        174,
        "Gothic",
        ["victorian", "wit", "art"],
        "A portrait ages and sins while its subject stays young and beautiful.",
      ],
    ],
  ],
  [
    "Fyodor Dostoevsky",
    1821,
    1881,
    [
      [
        "Crime and Punishment",
        1866,
        2554,
        "Literary Fiction",
        ["russian", "guilt"],
        "A destitute student commits murder and cannot escape his conscience.",
      ],
    ],
  ],
  [
    "Leo Tolstoy",
    1828,
    1910,
    [
      [
        "Anna Karenina",
        1878,
        1399,
        "Literary Fiction",
        ["russian", "marriage plot"],
        "A society wife's affair unravels her life in imperial Russia.",
      ],
      [
        "War and Peace",
        1869,
        2600,
        "Historical Fiction",
        ["russian", "napoleonic wars"],
        "Five aristocratic families live through Napoleon's invasion of Russia.",
      ],
    ],
  ],
  [
    "Franz Kafka",
    1883,
    1924,
    [
      [
        "Metamorphosis",
        1915,
        5200,
        "Literary Fiction",
        ["absurd", "short"],
        "Gregor Samsa wakes one morning transformed into a monstrous insect.",
      ],
    ],
  ],
  [
    "Jack London",
    1876,
    1916,
    [
      [
        "The Call of the Wild",
        1903,
        215,
        "Adventure",
        ["dogs", "klondike", "short"],
        "Buck, a stolen house dog, answers the wild in the Yukon.",
      ],
    ],
  ],
];

const readers = [
  ["Marigold", "Reads anything with a ghost or a governess in it."],
  ["Teodor", "Long Russian novels on long train rides."],
  ["Priya", "Science fiction first, then everything else."],
  ["Oskar", "Sea stories, mysteries, and the occasional children's book for old times' sake."],
];

const reviews: [reader: string, book: string, rating: number, body: string][] = [
  ["Marigold", "Jane Eyre", 5, "Reader, I loved it. The red-room chapter still gives me chills."],
  [
    "Marigold",
    "Dracula",
    4,
    "The epistolary format makes the dread creep up on you. Mina is the real hero.",
  ],
  [
    "Marigold",
    "Wuthering Heights",
    3,
    "Magnificent moors, insufferable people. Which I think is the point.",
  ],
  ["Marigold", "Pride and Prejudice", 5, "Funnier every time I reread it."],
  [
    "Teodor",
    "Crime and Punishment",
    5,
    "A fever dream with a conscience. Porfiry's interviews are perfect.",
  ],
  ["Teodor", "Anna Karenina", 5, "Levin's mowing chapter alone is worth the trip."],
  ["Teodor", "War and Peace", 4, "Skim the philosophy appendices; don't skim Natasha."],
  ["Teodor", "Metamorphosis", 4, "Short, strange and sadder than I expected."],
  ["Priya", "The Time Machine", 5, "Invented a genre in a hundred pages."],
  ["Priya", "The War of the Worlds", 4, "The heat-ray scenes have aged remarkably well."],
  ["Priya", "Frankenstein", 5, "Not a monster story so much as a story about who the monster is."],
  [
    "Priya",
    "Twenty Thousand Leagues under the Sea",
    3,
    "Wonderful ideas, but so many fish catalogues.",
  ],
  ["Oskar", "Moby-Dick; or, The Whale", 4, "The cetology chapters are the book. Fight me."],
  ["Oskar", "Treasure Island", 5, "Long John Silver is the best villain in English."],
  [
    "Oskar",
    "The Hound of the Baskervilles",
    5,
    "Holmes at his best, and the moor does half the work.",
  ],
  ["Oskar", "Alice's Adventures in Wonderland", 4, "Better as an adult, honestly."],
];

const shelves: [reader: string, book: string, shelf: string][] = [
  ["Marigold", "Emma", "reading"],
  ["Marigold", "The Picture of Dorian Gray", "want_to_read"],
  ["Teodor", "A Tale of Two Cities", "want_to_read"],
  ["Priya", "The Call of the Wild", "reading"],
  ["Oskar", "Around the World in Eighty Days", "want_to_read"],
];

const genres = new Map<string, Genre>();
const tags = new Map<string, Tag>();
for (const [name, born, died, books] of catalog) {
  const author = await Author.createBang({ name, born, died });
  for (const [title, published_year, gutenberg_id, genreName, tagNames, description] of books) {
    if (!genres.has(genreName)) genres.set(genreName, await Genre.createBang({ name: genreName }));
    const book = await author.books.createBang({
      title,
      published_year,
      gutenberg_id,
      description,
      genre: genres.get(genreName),
    });
    for (const tagName of tagNames) {
      if (!tags.has(tagName)) tags.set(tagName, await Tag.createBang({ name: tagName }));
      await book.taggings.createBang({ tag: tags.get(tagName) });
    }
  }
}

const byTitle = async (title: string) => Book.findByBang({ title });
const byName = new Map<string, Reader>();
for (const [name, bio] of readers) byName.set(name, await Reader.createBang({ name, bio }));
for (const [reader, title, rating, body] of reviews) {
  await (await byTitle(title)).reviews.createBang({ reader: byName.get(reader), rating, body });
}
for (const [reader, title, shelf] of reviews.map(([r, t]) => [r, t, "read"]).concat(shelves)) {
  await byName.get(reader)!.shelvings.createBang({ book: await byTitle(title), shelf });
}

console.log(`Seeded ${await Book.count()} public domain books by ${catalog.length} authors.`);
