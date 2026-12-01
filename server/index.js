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
    password: '', // Put your password here when running locally
    port: 5432,
});

await db.connect();

// ---------- View engine + shared layout ----------
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layout');

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------- Global Session Middleware ----------
// Makes the current user available in every EJS file
app.use(async (req, res, next) => {
    if (!req.session.user_id) {
        res.locals.user = null;
        return next();
    }
    try {
        const r = await db.query('SELECT user_id, username FROM users WHERE user_id = $1', [req.session.user_id]);
        res.locals.user = r.rows[0] || null;
    } catch {
        res.locals.user = null;
    }
    next();
});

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

// Reusable book query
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

app.get('/', async (req, res) => {
    try {
        const result = await db.query(`${BOOKS_QUERY} ${GROUP_BY} ORDER BY books.book_id ASC LIMIT 6`);
        res.render('home', { title: 'Home', books: result.rows });
    } catch (error) {
        console.error(error);
        res.status(500).send('Error loading home page');
    }
});

// Book listing page with filtering/sorting
app.get('/books', async (req, res) => {
    try {
        const { search = '', genre = '', sort = 'title' } = req.query;

        let query = `${BOOKS_QUERY}
            WHERE (
                books.title ILIKE $1
                OR books.author ILIKE $1
                OR genres.genre_name ILIKE $1
            )`;
        const params = [`%${search}%`];

        if (genre !== '') {
            params.push(genre);
            query += ` AND books.genre_id = $${params.length}`;
        }

        query += ` ${GROUP_BY}`;

        if (sort === 'date') {
            query += ` ORDER BY books.publication_date DESC NULLS LAST`;
        } else if (sort === 'rating') {
            query += ` ORDER BY avg_rating DESC NULLS LAST`;
        } else {
            query += ` ORDER BY books.title ASC`;
        }

        const result = await db.query(query, params);
        const genres = await db.query('SELECT genre_id, genre_name FROM genres ORDER BY genre_name');

        res.render('index', {
            title: 'All Books',
            books: result.rows,
            genres: genres.rows,
            search, genre, sort,
        });
    } catch (error) {
        console.error(error);
        res.status(500).send('Error loading books');
    }
});

app.get('/books/:id', async (req, res) => {
    try {
        const bookResult = await db.query(`${BOOKS_QUERY} WHERE books.book_id = $1 ${GROUP_BY}`, [req.params.id]);
        if (bookResult.rows.length === 0) return res.status(404).render('404', { title: 'Book not found' });

        const reviewsResult = await db.query(`
            SELECT users.username, reviews.rating, reviews.review_text, reviews.created_at
            FROM reviews JOIN users ON reviews.user_id = users.user_id
            WHERE reviews.book_id = $1 ORDER BY reviews.created_at DESC
        `, [req.params.id]);

        res.render('book', {
            title: bookResult.rows[0].title,
            book: bookResult.rows[0],
            reviews: reviewsResult.rows
        });
    } catch (error) {
        console.error(error);
        res.status(500).send('Error loading book');
    }
});

// ---------- Auth Page Routes ----------
app.get('/login', (req, res) => {
    if (req.session.user_id) return res.redirect('/');
    res.render('login', { title: 'Log in', error: null, username: '' });
});

app.get('/register', (req, res) => {
    if (req.session.user_id) return res.redirect('/');
    res.render('register', { title: 'Register', error: null, username: '' });
});

// ---------- JSON API & Actions ----------

// Autocomplete Search API
app.get('/api/suggestions', async (req, res) => {
    try {
        const q = (req.query.q || '').trim();
        if (q.length < 2) return res.json([]);
        
        const result = await db.query(`
            SELECT DISTINCT title, author
            FROM books
            WHERE title ILIKE $1 OR author ILIKE $1
            ORDER BY title ASC LIMIT 6
        `, [`%${q}%`]);

        const suggestions = [...new Set(result.rows.map(r => `${r.title} — ${r.author}`))];
        res.json(suggestions);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Suggestion lookup failed' });
    }
});

app.get('/api/books', async (req, res) => {
    // (Leave your existing /api/books code here)
    try {
        const { search = '', genre = '', sort = 'title' } = req.query;
        let query = `${BOOKS_QUERY} WHERE (books.title ILIKE $1 OR books.author ILIKE $1 OR genres.genre_name ILIKE $1)`;
        const params = [`%${search}%`];
        if (genre !== '') { params.push(genre); query += ` AND books.genre_id = $${params.length}`; }
        query += ` ${GROUP_BY}`;
        if (sort === 'date') query += ` ORDER BY books.publication_date DESC NULLS LAST`;
        else if (sort === 'rating') query += ` ORDER BY avg_rating DESC NULLS LAST`;
        else query += ` ORDER BY books.title ASC`;
        const result = await db.query(query, params);
        res.json(result.rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error fetching books' });
    }
});

// Submit a Review (Now redirects for HTML forms)
app.post('/books/:id/reviews', async (req, res) => {
    const wantsHtml = req.accepts('html') && !req.accepts('json');
    try {
        const { rating, review_text } = req.body;
        const user_id = req.session.user_id;

        if (!user_id) {
            if (wantsHtml) return res.redirect('/login');
            return res.status(401).send('You must be logged in to submit a review');
        }

        const numericRating = Number(rating);
        if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
            if (wantsHtml) return res.status(400).send('Rating must be 1–5');
            return res.status(400).json({ error: 'Rating must be 1–5' });
        }

        // ON CONFLICT allows users to update their existing review
        const result = await db.query(`
            INSERT INTO reviews (book_id, user_id, rating, review_text)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (book_id, user_id) 
            DO UPDATE SET rating = EXCLUDED.rating, review_text = EXCLUDED.review_text, created_at = CURRENT_TIMESTAMP
            RETURNING *
        `, [req.params.id, user_id, numericRating, review_text || null]);

        if (wantsHtml) return res.redirect(`/books/${req.params.id}`);
        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error(error);
        if (wantsHtml) return res.status(500).send('Error submitting review');
        res.status(500).send('Error submitting review');
    }
});

// Register (Now supports HTML form validation errors)
app.post('/api/register', async (req, res) => {
    const wantsHtml = req.accepts('html') && !req.accepts('json');
    const { username, password } = req.body;
    const fail = (status, message) => {
        if (wantsHtml) return res.status(status).render('register', { title: 'Register', error: message, username: username || '' });
        res.status(status).json({ error: message });
    };

    try {
        if (!username || !password) return fail(400, 'Username and password are required');
        if (username.length < 3) return fail(400, 'Username must be at least 3 characters');
        if (password.length < 6) return fail(400, 'Password must be at least 6 characters');

        const existing = await db.query('SELECT 1 FROM users WHERE username = $1', [username]);
        if (existing.rows.length > 0) return fail(409, 'Username already exists');

        const result = await db.query(`INSERT INTO users (username, password) VALUES ($1, $2) RETURNING user_id, username`, [username, password]);
        req.session.user_id = result.rows[0].user_id;

        if (wantsHtml) return res.redirect('/');
        res.status(201).json({ message: 'User registered successfully', user: result.rows[0] });
    } catch (error) {
        console.error(error);
        fail(500, 'Registration failed');
    }
});

// Login (Now supports HTML form validation errors)
app.post('/api/login', async (req, res) => {
    const wantsHtml = req.accepts('html') && !req.accepts('json');
    const { username, password } = req.body;
    const fail = (status, message) => {
        if (wantsHtml) return res.status(status).render('login', { title: 'Log in', error: message, username: username || '' });
        res.status(status).json({ error: message });
    };

    try {
        if (!username || !password) return fail(400, 'Username and password are required');

        const result = await db.query('SELECT * FROM users WHERE username = $1 AND password = $2', [username, password]);
        if (result.rows.length === 0) return fail(401, 'Invalid username or password');

        req.session.user_id = result.rows[0].user_id;

        if (wantsHtml) return res.redirect('/');
        res.json({ message: 'Login successful', user: { user_id: result.rows[0].user_id, username: result.rows[0].username } });
    } catch (error) {
        console.error(error);
        fail(500, 'Login failed');
    }
});

// Logout (Now redirects for HTML forms)
app.post('/api/logout', (req, res) => {
    const wantsHtml = req.accepts('html') && !req.accepts('json');
    req.session.destroy((error) => {
        if (error) {
            if (wantsHtml) return res.status(500).send('Logout failed');
            return res.status(500).json({ error: 'Logout failed' });
        }
        if (wantsHtml) return res.redirect('/');
        res.json({ message: 'Logout successful' });
    });
});

app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});