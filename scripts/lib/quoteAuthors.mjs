// Curated authors for the quote bank (see scripts/buildQuoteBank.mjs). Chosen for variety of era,
// field, gender and culture, and for quotes that suit all ages. No current political figures.
//
// page:  exact English Wikiquote page title
// name:  name shown in the app (defaults to the page title)
// field: broad field, used to give each day authors from different fields

const entries = {
  science: [
    'Albert Einstein', 'Marie Curie', 'Isaac Newton', 'Galileo Galilei', 'Charles Darwin', 'Richard Feynman',
    'Carl Sagan', 'Nikola Tesla', 'Ada Lovelace', 'Rosalind Franklin', 'Jane Goodall', 'Stephen Hawking',
    'Louis Pasteur', 'Johannes Kepler', 'Michael Faraday', 'James Clerk Maxwell', 'Max Planck', 'Niels Bohr',
    'Emmy Noether', 'Alan Turing', 'Grace Hopper', 'Rachel Carson', 'Alexander von Humboldt', 'Alexander Fleming',
    'Edwin Hubble', 'Carl Friedrich Gauss', 'Henri Poincaré', 'Leonhard Euler', 'Vera Rubin', 'C. V. Raman',
    'Avicenna', 'Florence Nightingale', 'Santiago Ramón y Cajal', 'Ernest Rutherford', 'Jonas Salk',
    'Dmitri Mendeleev', 'Enrico Fermi', 'Paul Dirac', 'Freeman Dyson', 'E. O. Wilson',
    'Sylvia Earle', 'David Attenborough', 'Hippocrates', 'Archimedes', 'William Herschel', 'Jagadish Chandra Bose',
    'Margaret Mead', 'Benoit Mandelbrot', 'Edward Jenner',
  ],
  exploration: [
    'Neil Armstrong', 'Yuri Gagarin', 'Amelia Earhart', 'Ernest Shackleton', 'Edmund Hillary',
    'Valentina Tereshkova', 'Roald Amundsen', 'Jacques Cousteau', 'Fridtjof Nansen',
  ],
  literature: [
    'William Shakespeare', 'Jane Austen', 'Charles Dickens', 'Mark Twain', 'Leo Tolstoy', 'Fyodor Dostoevsky',
    'Victor Hugo', 'Miguel de Cervantes', 'Johann Wolfgang von Goethe', 'Homer', 'Virginia Woolf', 'George Eliot',
    'Emily Dickinson', 'Walt Whitman', 'Ralph Waldo Emerson', 'Henry David Thoreau', 'Oscar Wilde',
    'Charlotte Brontë', 'Mary Shelley', 'Louisa May Alcott', 'Toni Morrison', 'Maya Angelou', 'Langston Hughes',
    'James Baldwin', 'Zora Neale Hurston', 'Chinua Achebe', 'Gabriel García Márquez', 'Jorge Luis Borges',
    'Pablo Neruda', 'Octavio Paz', 'Isabel Allende', 'Haruki Murakami', 'Rabindranath Tagore', 'Rumi',
    'Omar Khayyám', 'Khalil Gibran', 'Naguib Mahfouz', 'Anton Chekhov', 'Hermann Hesse', 'Rainer Maria Rilke',
    'Albert Camus', 'Antoine de Saint-Exupéry', 'Jules Verne', 'J. R. R. Tolkien', 'C. S. Lewis', 'Lewis Carroll',
    'Roald Dahl', 'Dr. Seuss', 'Hans Christian Andersen', 'Lucy Maud Montgomery', 'Agatha Christie',
    'Arthur Conan Doyle', 'Ursula K. Le Guin', 'Isaac Asimov', 'Ray Bradbury', 'Terry Pratchett',
    'Ernest Hemingway', 'Harper Lee', 'Samuel Johnson', 'Alexander Pope', 'William Blake', 'William Wordsworth',
    'Robert Frost', 'Wisława Szymborska', 'Czesław Miłosz', 'Isaac Bashevis Singer', 'Primo Levi', 'Anne Frank',
    'Matsuo Bashō', 'Murasaki Shikibu', 'Sappho', 'Pearl S. Buck', 'Harriet Beecher Stowe',
    'Chimamanda Ngozi Adichie', 'Wole Soyinka', 'Saadi', 'Aesop', 'Robert Louis Stevenson', 'Douglas Adams',
    'A. A. Milne', 'Beatrix Potter', 'E. B. White', 'Mary Oliver', 'Lu Xun', 'Thomas Mann', 'Marcel Proust',
    'Gustave Flaubert', 'Honoré de Balzac', 'John Milton', 'Horace', 'Ovid', 'Virgil', 'Henrik Ibsen', 'Nikolai Gogol',
    'Ivan Turgenev', 'Herman Melville', 'Jonathan Swift', 'John Keats', 'Jean de La Fontaine', 'Arthur C. Clarke',
    'H. G. Wells', 'John Steinbeck', 'Robert Burns', 'William Butler Yeats',
  ],
  philosophy: [
    'Socrates', 'Plato', 'Aristotle', 'Epictetus', 'Marcus Aurelius', { page: 'Seneca the Younger', name: 'Seneca' },
    'Cicero', 'Epicurus', 'Heraclitus', { page: 'Laozi', name: 'Lao Tzu' }, 'Confucius', 'Mencius', 'Zhuangzi',
    'Baruch Spinoza', 'Immanuel Kant', 'Voltaire', 'Jean-Jacques Rousseau', 'Michel de Montaigne',
    'Bertrand Russell', 'Hannah Arendt', 'Simone de Beauvoir', 'Mary Wollstonecraft', 'John Stuart Mill',
    'William James', 'Martin Buber', 'Maimonides', 'Blaise Pascal', 'Francis Bacon', 'René Descartes',
    'Albert Schweitzer', 'Viktor Frankl', 'Carl Jung', 'Ibn Khaldun', 'Democritus', 'John Locke',
  ],
  education: [
    'Maria Montessori', 'John Dewey', 'Jean Piaget', 'Helen Keller', 'Booker T. Washington', 'Abraham Maslow',
    'Joseph Campbell', 'Peter Drucker',
  ],
  arts: [
    'Leonardo da Vinci', 'Michelangelo', 'Vincent van Gogh', 'Pablo Picasso', 'Frida Kahlo', 'Claude Monet',
    'Henri Matisse', "Georgia O'Keeffe", 'Auguste Rodin', 'Paul Cézanne', 'Wassily Kandinsky', 'Marc Chagall',
    'Ansel Adams', 'Dorothea Lange', 'Henri Cartier-Bresson', 'Frank Lloyd Wright', 'Coco Chanel', 'Paul Klee',
    'Edgar Degas',
  ],
  music: [
    'Wolfgang Amadeus Mozart', 'Ludwig van Beethoven', 'Frédéric Chopin', 'Pyotr Ilyich Tchaikovsky',
    'Igor Stravinsky', 'Leonard Bernstein', 'Duke Ellington', 'Ella Fitzgerald', 'Nina Simone', 'Bob Marley',
    'John Lennon', 'Yehudi Menuhin', 'Giuseppe Verdi', 'Claude Debussy', 'Ray Charles',
  ],
  film: [
    'Charlie Chaplin', 'Walt Disney', 'Audrey Hepburn', 'Akira Kurosawa', 'Fred Rogers', 'Jim Henson',
    'Hayao Miyazaki', 'Martha Graham', 'Isadora Duncan', 'Marcel Marceau', 'Ingrid Bergman', 'Satyajit Ray',
  ],
  sport: [
    'Pelé', 'Jesse Owens', 'Arthur Ashe', 'Bruce Lee', 'Jackie Robinson', 'John Wooden', 'Michael Jordan',
  ],
  leadership: [
    'Abraham Lincoln', 'Nelson Mandela', 'Mahatma Gandhi', 'Eleanor Roosevelt', 'Martin Luther King Jr.',
    'Frederick Douglass', 'Susan B. Anthony', 'Rosa Parks', 'Benjamin Franklin', 'Jane Addams', 'Sojourner Truth',
    'Wangari Maathai', 'Dag Hammarskjöld',
  ],
  invention: [
    'Thomas Edison', 'Alexander Graham Bell', 'Orville Wright', 'Steve Jobs', 'Steve Wozniak', 'Soichiro Honda',
    'Hedy Lamarr', 'Tim Berners-Lee',
  ],
};

function build() {
  const seen = new Set();
  const authors = [];
  for (const [field, list] of Object.entries(entries)) {
    for (const entry of list) {
      const { page, name = page } = typeof entry === 'string' ? { page: entry } : entry;
      if (seen.has(page)) continue;
      seen.add(page);
      authors.push({ page, name, field });
    }
  }
  return authors;
}

export const QUOTE_AUTHORS = build();
