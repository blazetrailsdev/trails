let sequence = 0;

function next(word: string): string {
  return `${word} ${(sequence += 1)}`;
}

export const FFaker = {
  Name: {
    name: () => next("Hermione Granger"),
    firstName: () => next("Hermione"),
    lastName: () => next("Granger"),
  },
  Lorem: {
    word: () => next("dolorem"),
    sentence: () => `${next("Voluptas quia tempora")}.`,
  },
};
