const mysql = require('mysql2');
require('dotenv').config();

// Create MySQL connection using environment variables
const db = mysql.createConnection({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || 'password123',
  database: process.env.DB_NAME || 'luct_portal'
});

// Connect to MySQL
db.connect(err => {
  if (err) {
    console.error('❌ Database connection failed:', err.stack);
    process.exit(1); // Exit if connection fails
  } else {
    console.log('✅ Connected to Khakas MySQL database');
  }
});

module.exports = db;
