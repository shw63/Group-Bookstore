import express from 'express';
import { Client } from 'pg';
import session from 'express-session';
import expressLayouts from 'express-ejs-layouts';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(session({
    secret: 'secret-key',
    resave: false,
    saveUninitialized: false
}));

const port = 3000;

const db = new Client({
    user: 'postgres',
    host: 'localhost',
    database: 'bookstore',
    password: '', // pgAdmin password goes here
    port: 5432,
});

await db.connect();

// ---------- View engine + shared layout ----------
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layout'); // views/layout.ejs

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------- Helpers available in every view ----------
app.locals.formatDate = (value) => {
    if (!value) return 'Unknown';
    return new Date(value).toLocaleDateString('en-US', {
        year: 'numeric', month: 'long', day: 'numeric'
    });
};

app.locals.stars = (rating) => {
    const rounded = Math.round(Number(rating) || 0);
    return '★'.repeat(rounded) + '☆'.repeat(Math.max(0, 5 - rounded));
};

// Reusable book query (book + genre + rating stats)
const BOOKS_QUERY = `
    SELECT
        books.*,
        genres.genre_name,
        ROUND(AVG(reviews.rating), 1) AS avg_rating,
        COUNT(reviews.review_id)      AS review_count
    FROM books
    LEFT JOIN genres  ON books.genre_id = genres.genre_id
    LEFT JOIN reviews ON reviews.book_id = books.book_id
`;

const GROUP_BY = `GROUP BY books.book_id, genres.genre_name`;

// ---------- Pages ----------

// Home page
app.get('/', async (req, res) => {
    try {
        const result = await db.query(
            `${BOOKS_QUERY} ${GROUP_BY} ORDER BY books.book_id ASC LIMIT 6`
        );
        res.render('home', { title: 'Home', books: result.rows });
    } catch (error) {
        console.error(error);
        res.status(500).send('Error loading home page');
    }
});

// Book listing ("lending") page
app.get('/books', async (req, res) => {
    try {
        const result = await db.query(
            `${BOOKS_QUERY} ${GROUP_BY} ORDER BY books.title ASC`
        );
        res.render('index', { title: 'All Books', books: result.rows });
    } catch (error) {
        console.error(error);
        res.status(500).send('Error loading books');
    }
});

// Book detail page
app.get('/books/:id', async (req, res) => {
    try {
        const bookResult = await db.query(
            `${BOOKS_QUERY} WHERE books.book_id = $1 ${GROUP_BY}`,
            [req.params.id]
        );

        if (bookResult.rows.length === 0) {
            return res.status(404).render('404', { title: 'Book not found' });
        }

        const reviewsResult = await db.query(`
            SELECT
                users.username,
                reviews.rating,
                reviews.review_text,
                reviews.created_at
            FROM reviews
            JOIN users ON reviews.user_id = users.user_id
            WHERE reviews.book_id = $1
            ORDER BY reviews.created_at DESC
        `, [req.params.id]);

        res.render('book', {
            title: bookResult.rows[0].title,
            book: bookResult.rows[0],
            reviews: reviewsResult.rows,
            user: req.session.user_id
        });
    } catch (error) {
        console.error(error);
        res.status(500).send('Error loading book');
    }
});

// ---------- JSON API
// Books api now supports search/sort by title, author, or genre
app.get('/api/books', async (req, res) => {
    try {
        const { search = '', genre = '', sort = 'title' } = req.query;

        let query = `
            SELECT
                books.*,
                genres.genre_name,
                ROUND(AVG(reviews.rating), 1) AS avg_rating,
                COUNT(reviews.review_id) AS review_count
            FROM books
            LEFT JOIN genres ON books.genre_id = genres.genre_id
            LEFT JOIN reviews ON reviews.book_id = books.book_id
            WHERE (
                books.title ILIKE $1
                OR books.author ILIKE $1
                OR genres.genre_name ILIKE $1
            )
        `;

        const params = [`%${search}%`];

        if (genre !== '') {
            params.push(genre);
            query += ` AND books.genre_id = $${params.length}`;
        }

        query += ` GROUP BY books.book_id, genres.genre_name`;

        if (sort === 'date') {
            query += ` ORDER BY books.publication_date DESC NULLS LAST`;
        } else if (sort === 'rating') {
            query += ` ORDER BY avg_rating DESC NULLS LAST`;
        } else {
            query += ` ORDER BY books.title ASC`;
        }

        const result = await db.query(query, params);
        res.json(result.rows);

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error fetching books' });
    }
});


app.get('/api/books/:id', async (req, res) => {
    try {
        const book = await db.query(`
            SELECT books.*, genres.genre_name
            FROM books
            JOIN genres ON books.genre_id = genres.genre_id
            WHERE books.book_id = $1
        `, [req.params.id]);

        if (book.rows.length === 0) {
            return res.status(404).json({ error: 'Book not found' });
        }
        res.json(book.rows[0]);
    } catch (error) {
        console.error(error);
        res.status(500).send('Error fetching book');
    }
});

app.get('/api/books/:id/reviews', async (req, res) => {
    try {
        const reviews = await db.query(`
            SELECT users.username, reviews.rating, reviews.review_text, reviews.created_at
            FROM reviews
            JOIN users ON reviews.user_id = users.user_id
            WHERE reviews.book_id = $1
            ORDER BY reviews.created_at DESC
        `, [req.params.id]);
        res.json(reviews.rows);
    } catch (error) {
        console.error(error);
        res.status(500).send('Error fetching reviews');
    }
});

// Submit a review
app.post('/books/:id/reviews', async (req, res) => {
    try {
        const { rating, review_text } = req.body;
        const user_id = req.session.user_id;
        if (!user_id) {
            return res.status(401).send('You must be logged in to submit a review');
        }

        const result = await db.query(`
            INSERT INTO reviews (book_id, user_id, rating, review_text)
            VALUES ($1, $2, $3, $4)
            RETURNING *
        `, [req.params.id, user_id, rating, review_text]);

        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error(error);
        res.status(500).send('Error submitting review');
    }
});

// apis to handle user login, logout, and registration
// Register a new user
app.post('/api/register', async (req, res) => {
    try {
        const { username, password } = req.body;

        if (!username || !password) {
            return res.status(400).json({
                error: 'Username and password are required'
            });
        }

        // Check if username already exists
        const existingUser = await db.query(
            'SELECT * FROM users WHERE username = $1',
            [username]
        );

        if (existingUser.rows.length > 0) {
            return res.status(409).json({
                error: 'Username already exists'
            });
        }

        // Create user
        const result = await db.query(`
            INSERT INTO users (username, password)
            VALUES ($1, $2)
            RETURNING user_id, username
        `, [username, password]);

        res.status(201).json({
            message: 'User registered successfully',
            user: result.rows[0]
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Registration failed' });
    }
});


// Log in
app.post('/api/login', async (req, res) => {
    try {
        const { username, password } = req.body;

        if (!username || !password) {
            return res.status(400).json({
                error: 'Username and password are required'
            });
        }

        const result = await db.query(
            'SELECT * FROM users WHERE username = $1 AND password = $2',
            [username, password]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                error: 'Invalid username or password'
            });
        }

        req.session.user_id = result.rows[0].user_id;

        res.json({
            message: 'Login successful',
            user: {
                user_id: result.rows[0].user_id,
                username: result.rows[0].username
            }
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Login failed' });
    }
});


// Log out
app.post('/api/logout', (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            return res.status(500).json({
                error: 'Logout failed'
            });
        }

        res.json({ message: 'Logout successful' });
    });
});


// Check current login status
app.get('/api/me', async (req, res) => {
    try {
        if (!req.session.user_id) {
            return res.status(401).json({
                error: 'Not logged in'
            });
        }

        const result = await db.query(
            'SELECT user_id, username FROM users WHERE user_id = $1',
            [req.session.user_id]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                error: 'User not found'
            });
        }

        res.json(result.rows[0]);

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error checking login status' });
    }
});


app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});