const express = require('express');
const cors = require('cors');
const app = express();
require('dotenv').config();

// Middleware
app.use(cors()); // Enable CORS for frontend access
app.use(express.json()); // Parse incoming JSON requests

// Route imports
const authRoutes = require('./routes/auth');
const studentRoutes = require('./routes/student');
const lecturerRoutes = require('./routes/lecturer');
const prlRoutes = require('./routes/prl');
const plRoutes = require('./routes/pl');

// Route usage
app.use('/auth', authRoutes);          // 🔐 Authentication (login + register)
app.use('/student', studentRoutes);    // 🎓 Student dashboard
app.use('/lecturer', lecturerRoutes);  // 🧑‍🏫 Lecturer dashboard
app.use('/prl', prlRoutes);            // 🧑‍💼 Principal Lecturer dashboard
app.use('/pl', plRoutes);              // 🧑‍💻 Program Leader dashboard

// Root route
app.get('/', (req, res) => {
  res.send('🎓 LUCT Reporting System API is running');
});

// 404 fallback
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// Start server
const PORT = process.env.PORT || 3001;
app.listen(3001, () => console.log('Server running on port 3001'));

