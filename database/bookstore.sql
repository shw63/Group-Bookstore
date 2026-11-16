-- Create Tables
CREATE TABLE genres (
    genre_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    genre_name VARCHAR(100) UNIQUE NOT NULL
);

CREATE TABLE books (
    book_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    author VARCHAR(255) NOT NULL,
    genre_id INTEGER REFERENCES genres(genre_id),
    description TEXT,
    publication_date DATE,
    cover_image TEXT
);

CREATE TABLE users (
    user_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    password TEXT NOT NULL
);

CREATE TABLE reviews (
    review_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    book_id INTEGER NOT NULL REFERENCES books(book_id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    review_text TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (book_id, user_id)
);

-- Create Genres
INSERT INTO genres (genre_name)
VALUES
('Fantasy'),
('Science Fiction'),
('Mystery'),
('Horror'),
('Romance'),
('Philosophy'),
('Religion'),
('History'),
('Nonfiction');

-- Create sample books
INSERT INTO books (title, author, genre_id, description, publication_date, cover_image)
VALUES
-- Fantasy (1)
('The Hobbit', 'J.R.R. Tolkien',
 1, 'A hobbit joins a group of dwarves on an unexpected adventure.', '1937-09-21', 
 'https://www.thebookdesigner.com/wp-content/uploads/2023/12/The-Hobbit-Book-Cover-with-Smaug.png'),

-- Science Fiction (2)
('Dune', 'Frank Herbert',
 2, 'A young nobleman becomes involved in a struggle over a desert planet.', '1965-08-01',
 'https://www.adazing.com/wp-content/uploads/2023/07/Dune-Book-Covers-1965-first-edition.jpg'),

('1984', 'George Orwell',
 2, 'A man lives under an oppressive government that monitors its citizens.', '1949-06-08',
 'https://www.thebookdesigner.com/wp-content/uploads/2023/12/1984-book-cover-Mariner-Books-edition-1-683x1024.png'),

-- Mystery (3)
('The Murder of Roger Ackroyd', 'Agatha Christie',
 3, 'A detective investigates a mysterious murder in an English village.', '1926-06-01',
 'https://upload.wikimedia.org/wikipedia/en/5/57/The_Murder_of_Roger_Ackroyd_First_Edition_Cover_1926.jpg'),

-- Horror (4)
('The Shining', 'Stephen King',
 4, 'A family encounters unsettling events while staying at an isolated hotel.', '1977-01-28',
 'https://upload.wikimedia.org/wikipedia/commons/0/09/The_Shining_%281977%29_front_cover%2C_first_edition.jpg'),

-- Romance (5)
('Pride and Prejudice', 'Jane Austen',
 5, 'Two people navigate social expectations, misunderstandings, and romance.', '1813-01-28',
 'https://cdn.shopify.com/s/files/1/0674/5433/7265/files/9788835303824_p0.jpg'),

-- Philosophy (6)
('Meditations', 'Marcus Aurelius',
 6, 'Personal reflections on virtue, discipline, and living a meaningful life.', '0180-01-01',
 'https://fdslive.oup.com/covers/gab/180-0-72-jpg-RGB-85/9780199573202.jpg'),

('The Republic', 'Plato',
 6, 'A philosophical dialogue exploring justice and the ideal society.', '0380-01-01',
 'https://m.media-amazon.com/images/I/41wRKehVDJL._SY445_SX342_ML2_.jpg'),

-- Religion (7)
('The Bible', 'Various Authors',
 7, 'A collection of religious texts central to Christianity.', '0001-01-01',
 'https://cdn.shopify.com/s/files/1/0674/5433/7265/files/9780199535941_p0.jpg'),

('The Bhagavad Gita', 'Traditionally attributed to Vyasa',
 7, 'A Hindu philosophical text exploring duty, devotion, and spiritual knowledge.', '0001-01-01',
 'https://cdn.shopify.com/s/files/1/0674/5433/7265/files/9780140449181_p0.jpg'),

-- History (8)
('The Histories', 'Herodotus',
 8, 'An account of the Greco-Persian Wars and the peoples and cultures of the ancient world.', '0440-01-01',
 'https://cdn.shopify.com/s/files/1/0674/5433/7265/files/9780140449082_p0.jpg');
 
 -- Create sample users
INSERT INTO users (username, password)
VALUES
('seany8900', 'password123'),
('jane_doe', 'sample_password'),
('john_doe', 'sample_password');

-- Create sample reviews
INSERT INTO reviews (book_id, user_id, rating, review_text)
VALUES
(
    (SELECT book_id FROM books WHERE title = 'The Republic'),
    (SELECT user_id FROM users WHERE username = 'seany8900'),
    5,
    'An interesting exploration of justice and what makes a good society.'
),
(
    (SELECT book_id FROM books WHERE title = 'The Histories'),
    (SELECT user_id FROM users WHERE username = 'jane_doe'),
    4,
    'A fascinating account of ancient civilizations and historical events.'
),
(
    (SELECT book_id FROM books WHERE title = 'The Bhagavad Gita'),
    (SELECT user_id FROM users WHERE username = 'john_doe'),
    5,
    'A thought-provoking text about duty, morality, and spirituality.'
);