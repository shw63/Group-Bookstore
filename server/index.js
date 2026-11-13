import express from 'express';
import {Client} from 'pg';
import session from 'express-session';
const app = express();
app.use(session({
    secret: 'secret-key',
    resave: false,
    saveUninitialized: false
}));

const port = 3000;

const db = new Client({
    user: "postgres",
    host: "localhost",
    database: "bookstore",
    password: " ", // pgAdmin password goes here
    port: 5432,

});

db.connect();
// ejs 
app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));


// Routes
// get homepage placeholder
app.get('/', async (req, res) => {
});

// get books
app.get('/books', async (req, res) => {
    try {
        // fetch books from database and order them by title
        const books = await db.query('SELECT * FROM books ORDER by title ASC');
        // return books as json
        res.json(books.rows);
    } catch (error) {
        console.error(error);
        res.status(500).send('Error occurred while fetching books');
    }
});

// Get individual book
app.get('/books/:id', async (req, res) => {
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
        // return book as json
        res.json(book.rows[0]);

    } catch (error) {
        console.error(error);
        res.status(500).send('Error fetching book');
    }
});

// Get all reviews for a specific book
app.get('/books/:id/reviews', async (req, res) => {
    try {
        const reviews = await db.query(`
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
        // return reviews as json
        res.json(reviews.rows);

    } catch (error) {
        console.error(error);
        res.status(500).send('Error fetching reviews');
    }
});

// Submit a review for a book
app.post('/books/:id/reviews', async (req, res) => {
    try {
        const { rating, review_text } = req.body;
        // Assuming user_id is stored in session after login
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