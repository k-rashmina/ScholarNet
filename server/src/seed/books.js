// Sample library stock. Null omits an edition, while zero means sold out.
function editions(hardcover, paperback, ebook) {
  return [
    { format: "Hardcover", availableCopies: hardcover },
    { format: "Paperback", availableCopies: paperback },
    { format: "E-Book", availableCopies: ebook },
  ].filter((item) => item.availableCopies !== null);
}

export const books = [
  // Fiction
  {
    seedKey: "the-hobbit",
    title: "The Hobbit",
    author: "J.R.R. Tolkien",
    category: "Fiction",
    description:
      "Bilbo Baggins leaves his comfortable home to help a company of dwarves reclaim a mountain guarded by a dragon.",
    formats: editions(4, 0, 3),
  },
  {
    seedKey: "1984",
    title: "1984",
    author: "George Orwell",
    category: "Fiction",
    description:
      "Winston Smith rewrites history for a government that monitors its citizens. Keeping a private diary becomes an act of rebellion.",
    formats: editions(null, 6, 2),
  },
  {
    seedKey: "pride-and-prejudice",
    title: "Pride and Prejudice",
    author: "Jane Austen",
    category: "Fiction",
    description:
      "Elizabeth Bennet and Mr Darcy must reconsider their first impressions as courtship and family obligations bring them together.",
    formats: editions(2, 5, null),
  },
  {
    seedKey: "the-great-gatsby",
    title: "The Great Gatsby",
    author: "F. Scott Fitzgerald",
    category: "Fiction",
    description:
      "Nick Carraway watches his wealthy neighbour Jay Gatsby pursue a lost love on Long Island in the 1920s.",
    formats: editions(0, 0, 0),
  },
  {
    seedKey: "harry-potter-1",
    title: "Harry Potter and the Philosopher's Stone",
    author: "J.K. Rowling",
    category: "Fiction",
    description:
      "In his first year at Hogwarts, Harry discovers the wizarding world and investigates a secret hidden inside the school.",
    formats: editions(1, 8, 4),
  },

  // Non-Fiction
  {
    seedKey: "atomic-habits",
    title: "Atomic Habits",
    author: "James Clear",
    category: "Non-Fiction",
    description:
      "A self-help guide to changing daily routines by adjusting cues, rewards and the environment around you.",
    formats: editions(null, 8, 5),
  },
  {
    seedKey: "sapiens",
    title: "Sapiens: A Brief History of Humankind",
    author: "Yuval Noah Harari",
    category: "Non-Fiction",
    description:
      "A broad history of human societies that explores agriculture, shared beliefs, money and scientific discovery.",
    formats: editions(3, 2, null),
  },
  {
    seedKey: "becoming",
    title: "Becoming",
    author: "Michelle Obama",
    category: "Non-Fiction",
    description:
      "Michelle Obama recalls growing up in Chicago, building a career and raising a family in the White House.",
    formats: editions(6, null, 4),
  },
  {
    seedKey: "educated",
    title: "Educated",
    author: "Tara Westover",
    category: "Non-Fiction",
    description:
      "A memoir about growing up in rural Idaho without formal schooling and finding a path into university life.",
    formats: editions(2, 4, 0),
  },
  {
    seedKey: "steve-jobs",
    title: "Steve Jobs",
    author: "Walter Isaacson",
    category: "Non-Fiction",
    description:
      "A biography of the Apple co-founder drawn from interviews about his work, relationships and approach to product design.",
    formats: editions(null, 7, 1),
  },

  // Academic
  {
    seedKey: "introduction-to-algorithms",
    title: "Introduction to Algorithms",
    author:
      "Thomas H. Cormen, Charles E. Leiserson, Ronald L. Rivest and Clifford Stein",
    category: "Academic",
    description:
      "A computer science textbook covering algorithm analysis, data structures, graph algorithms and dynamic programming.",
    formats: editions(4, 6, 5),
  },
  {
    seedKey: "clean-code",
    title: "Clean Code",
    author: "Robert C. Martin",
    category: "Academic",
    description:
      "Programming examples illustrate how naming, small functions, automated tests and refactoring affect software maintenance.",
    formats: editions(null, null, 8),
  },
  {
    seedKey: "the-pragmatic-programmer",
    title: "The Pragmatic Programmer",
    author: "David Thomas and Andrew Hunt",
    category: "Academic",
    description:
      "Practical lessons on software design, debugging, automation and taking responsibility for the code you deliver.",
    formats: editions(2, 3, null),
  },
  {
    seedKey: "design-patterns",
    title: "Design Patterns: Elements of Reusable Object-Oriented Software",
    author: "Erich Gamma, Richard Helm, Ralph Johnson and John Vlissides",
    category: "Academic",
    description:
      "A catalogue of 23 reusable object-oriented design patterns with examples of when each pattern helps and what trade-offs it introduces.",
    formats: editions(0, 4, 2),
  },
  {
    seedKey: "computer-networks",
    title: "Computer Networks",
    author: "Andrew S. Tanenbaum and David J. Wetherall",
    category: "Academic",
    description:
      "The fifth edition explains how data travels through networks, from physical links to routing, transport protocols and applications.",
    formats: editions(4, null, 1),
  },

  // Comics and graphic novels
  {
    seedKey: "watchmen",
    title: "Watchmen",
    author: "Alan Moore and Dave Gibbons",
    category: "Comics",
    description:
      "The death of a former costumed hero draws his old colleagues into an investigation during a tense alternate Cold War.",
    formats: editions(null, 5, 4),
  },
  {
    seedKey: "batman-year-one",
    title: "Batman: Year One",
    author: "Frank Miller and David Mazzucchelli",
    category: "Comics",
    description:
      "Bruce Wayne returns to Gotham as police officer James Gordon arrives in the city. Both confront corruption in their first year.",
    formats: editions(2, 8, 3),
  },
  {
    seedKey: "the-complete-maus",
    title: "The Complete Maus",
    author: "Art Spiegelman",
    category: "Comics",
    description:
      "Art Spiegelman draws on conversations with his father to recount his parents’ survival of the Holocaust and its effects on their family.",
    formats: editions(0, 0, null),
  },
  {
    seedKey: "the-complete-persepolis",
    title: "The Complete Persepolis",
    author: "Marjane Satrapi",
    category: "Comics",
    description:
      "A graphic memoir of childhood in revolutionary Iran, adolescence in Vienna and the experience of returning home.",
    formats: editions(null, 3, 6),
  },
  {
    seedKey: "v-for-vendetta",
    title: "V for Vendetta",
    author: "Alan Moore and David Lloyd",
    category: "Comics",
    description:
      "In a dystopian Britain, Evey Hammond encounters a masked figure who challenges the regime controlling her daily life.",
    formats: editions(3, 2, 5),
  },
];
