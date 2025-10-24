import express from 'express';
import mysql from 'mysql2/promise';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '../.env') });

console.log('DB_PASSWORD:', process.env.DB_PASSWORD);
console.log('DB_NAME:', process.env.DB_NAME);

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Database connection
const db = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'luct_portal',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// JWT Secret
const JWT_SECRET = process.env.JWT_SECRET || 'luct-reporting-secret-key-2024';

// Initialize database tables
const initializeDatabase = async () => {
  try {
    // Users table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        user_type ENUM('student', 'lecturer', 'prl', 'pl') NOT NULL,
        student_id VARCHAR(50),
        employee_id VARCHAR(50),
        avatar VARCHAR(10),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    // Courses table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS courses (
        id INT AUTO_INCREMENT PRIMARY KEY,
        course_code VARCHAR(50) UNIQUE NOT NULL,
        course_name VARCHAR(255) NOT NULL,
        credits INT NOT NULL,
        semester INT NOT NULL,
        description TEXT,
        assigned_lecturer_id INT,
        created_by INT,
        status ENUM('active', 'inactive') DEFAULT 'active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (created_by) REFERENCES users(id)
      )
    `);

    // Lecturers table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS lecturers (
        id INT AUTO_INCREMENT PRIMARY KEY,
        employee_id VARCHAR(50) UNIQUE NOT NULL,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        department VARCHAR(255),
        specialization VARCHAR(255),
        created_by INT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (created_by) REFERENCES users(id)
      )
    `);

    // Ratings table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS ratings (
        id INT AUTO_INCREMENT PRIMARY KEY,
        student_id INT NOT NULL,
        lecturer_id INT NOT NULL,
        course_id INT NOT NULL,
        rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
        comment TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES users(id),
        FOREIGN KEY (lecturer_id) REFERENCES users(id),
        FOREIGN KEY (course_id) REFERENCES courses(id),
        UNIQUE KEY unique_rating (student_id, lecturer_id, course_id)
      )
    `);

    // Reports table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS reports (
        id INT AUTO_INCREMENT PRIMARY KEY,
        lecturer_id INT NOT NULL,
        course_id INT NOT NULL,
        report_date DATE NOT NULL,
        report_type ENUM('weekly', 'monthly', 'semester') NOT NULL,
        title VARCHAR(255) NOT NULL,
        content TEXT NOT NULL,
        status ENUM('submitted', 'under_review', 'approved', 'rejected') DEFAULT 'submitted',
        review_notes TEXT,
        reviewed_by INT,
        submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        reviewed_at TIMESTAMP NULL,
        FOREIGN KEY (lecturer_id) REFERENCES users(id),
        FOREIGN KEY (course_id) REFERENCES courses(id),
        FOREIGN KEY (reviewed_by) REFERENCES users(id)
      )
    `);

    // Student enrollments table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS student_enrollments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        student_id INT NOT NULL,
        course_id INT NOT NULL,
        enrolled_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES users(id),
        FOREIGN KEY (course_id) REFERENCES courses(id),
        UNIQUE KEY unique_enrollment (student_id, course_id)
      )
    `);

    // Classes table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS classes (
        id INT AUTO_INCREMENT PRIMARY KEY,
        course_id INT NOT NULL,
        lecturer_id INT NOT NULL,
        class_date DATE NOT NULL,
        start_time TIME NOT NULL,
        end_time TIME NOT NULL,
        topic VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (course_id) REFERENCES courses(id),
        FOREIGN KEY (lecturer_id) REFERENCES users(id)
      )
    `);

    console.log('✅ Database tables initialized successfully');

  } catch (error) {
    console.error('❌ Database initialization error:', error);
  }
};

// Authentication middleware
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid token' });
    }
    req.user = user;
    next();
  });
};

// Routes

// 1. User Registration
app.post('/api/register', async (req, res) => {
  try {
    const { name, email, password, user_type, student_id, employee_id } = req.body;

    // Validate required fields
    if (!name || !email || !password || !user_type) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    // Check if user already exists
    const [existingUsers] = await db.execute(
      'SELECT * FROM users WHERE email = ?',
      [email]
    );

    if (existingUsers.length > 0) {
      return res.status(400).json({ error: 'User with this email already exists' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Insert new user
    const [result] = await db.execute(
      'INSERT INTO users (name, email, password, user_type, student_id, employee_id, avatar) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        name,
        email,
        hashedPassword,
        user_type,
        student_id || null,
        employee_id || null,
        name.split(' ').map(n => n[0]).join('').toUpperCase()
      ]
    );

    // Get the created user (without password)
    const [users] = await db.execute(
      'SELECT id, name, email, user_type, student_id, employee_id, avatar, created_at FROM users WHERE id = ?',
      [result.insertId]
    );

    const user = users[0];

    // Generate JWT token
    const token = jwt.sign(
      { 
        id: user.id, 
        email: user.email, 
        type: user.user_type,
        name: user.name 
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.status(201).json({
      success: true,
      message: 'User registered successfully',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        type: user.user_type,
        studentId: user.student_id,
        employeeId: user.employee_id,
        avatar: user.avatar
      }
    });

  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Internal server error during registration' });
  }
});

// 2. User Login
app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    // Find user by email
    const [users] = await db.execute(
      'SELECT * FROM users WHERE email = ?',
      [email]
    );

    if (users.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = users[0];
    
    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    
    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Generate JWT token
    const token = jwt.sign(
      { 
        id: user.id, 
        email: user.email, 
        type: user.user_type,
        name: user.name 
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        type: user.user_type,
        studentId: user.student_id,
        employeeId: user.employee_id,
        avatar: user.avatar
      },
      message: 'Login successful'
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error during login' });
  }
});

// 3. Rating System Routes

// Submit a rating
app.post('/api/ratings', authenticateToken, async (req, res) => {
  try {
    const { lecturer_id, course_id, rating, comment } = req.body;
    const student_id = req.user.id;

    // Validate rating
    if (rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5' });
    }

    // Check if student has already rated this lecturer for this course
    const [existingRatings] = await db.execute(
      'SELECT * FROM ratings WHERE student_id = ? AND lecturer_id = ? AND course_id = ?',
      [student_id, lecturer_id, course_id]
    );

    if (existingRatings.length > 0) {
      return res.status(400).json({ error: 'You have already rated this lecturer for this course' });
    }

    // Insert new rating
    const [result] = await db.execute(
      'INSERT INTO ratings (student_id, lecturer_id, course_id, rating, comment) VALUES (?, ?, ?, ?, ?)',
      [student_id, lecturer_id, course_id, rating, comment || null]
    );

    res.status(201).json({
      success: true,
      message: 'Rating submitted successfully',
      ratingId: result.insertId
    });

  } catch (error) {
    console.error('Submit rating error:', error);
    res.status(500).json({ error: 'Failed to submit rating' });
  }
});

// Get ratings for a lecturer
app.get('/api/lecturers/:lecturerId/ratings', authenticateToken, async (req, res) => {
  try {
    const { lecturerId } = req.params;

    const [ratings] = await db.execute(`
      SELECT 
        r.*,
        s.name as student_name,
        s.student_id,
        c.course_code,
        c.course_name,
        u.name as lecturer_name
      FROM ratings r
      JOIN users s ON r.student_id = s.id
      JOIN courses c ON r.course_id = c.id
      JOIN users u ON r.lecturer_id = u.id
      WHERE r.lecturer_id = ?
      ORDER BY r.created_at DESC
    `, [lecturerId]);

    res.json({
      success: true,
      ratings
    });

  } catch (error) {
    console.error('Get lecturer ratings error:', error);
    res.status(500).json({ error: 'Failed to fetch ratings' });
  }
});

// Get average rating for a lecturer
app.get('/api/lecturers/:lecturerId/average-rating', authenticateToken, async (req, res) => {
  try {
    const { lecturerId } = req.params;

    const [result] = await db.execute(`
      SELECT 
        AVG(rating) as average_rating, 
        COUNT(*) as total_ratings,
        COUNT(CASE WHEN rating = 5 THEN 1 END) as five_star,
        COUNT(CASE WHEN rating = 4 THEN 1 END) as four_star,
        COUNT(CASE WHEN rating = 3 THEN 1 END) as three_star,
        COUNT(CASE WHEN rating = 2 THEN 1 END) as two_star,
        COUNT(CASE WHEN rating = 1 THEN 1 END) as one_star
      FROM ratings 
      WHERE lecturer_id = ?
    `, [lecturerId]);

    const stats = result[0];

    res.json({
      success: true,
      averageRating: stats.average_rating ? parseFloat(stats.average_rating).toFixed(1) : 0,
      totalRatings: stats.total_ratings,
      ratingBreakdown: {
        fiveStar: stats.five_star,
        fourStar: stats.four_star,
        threeStar: stats.three_star,
        twoStar: stats.two_star,
        oneStar: stats.one_star
      }
    });

  } catch (error) {
    console.error('Get average rating error:', error);
    res.status(500).json({ error: 'Failed to fetch average rating' });
  }
});

// Get student's rating history
app.get('/api/students/ratings', authenticateToken, async (req, res) => {
  try {
    const student_id = req.user.id;

    const [ratings] = await db.execute(`
      SELECT 
        r.*,
        c.course_code,
        c.course_name,
        u.name as lecturer_name
      FROM ratings r
      JOIN courses c ON r.course_id = c.id
      JOIN users u ON r.lecturer_id = u.id
      WHERE r.student_id = ?
      ORDER BY r.created_at DESC
    `, [student_id]);

    res.json({
      success: true,
      ratings
    });

  } catch (error) {
    console.error('Get student ratings error:', error);
    res.status(500).json({ error: 'Failed to fetch rating history' });
  }
});

// 4. Dashboard Stats (Updated with real data)
app.get('/api/dashboard/stats', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const userType = req.user.type;

    let stats = [];

    if (userType === 'prl') {
      // PRL Dashboard Stats
      const [courseCount] = await db.execute(
        'SELECT COUNT(*) as count FROM courses WHERE created_by = ?',
        [userId]
      );
      
      const [lecturerCount] = await db.execute(
        'SELECT COUNT(*) as count FROM lecturers WHERE created_by = ?',
        [userId]
      );
      
      const [reportCount] = await db.execute(
        'SELECT COUNT(*) as count FROM reports WHERE reviewed_by = ? AND status = "approved"',
        [userId]
      );

      const [pendingReports] = await db.execute(
        'SELECT COUNT(*) as count FROM reports WHERE status = "submitted" OR status = "under_review"'
      );

      stats = [
        { title: 'Courses Managed', value: courseCount[0].count, change: 'Your stream', color: '#00d4ff', icon: 'courses' },
        { title: 'Lecturers', value: lecturerCount[0].count, change: 'Under supervision', color: '#00ff88', icon: 'students' },
        { title: 'Reports Reviewed', value: reportCount[0].count, change: 'Approved reports', color: '#ffd700', icon: 'reports' },
        { title: 'Pending Reviews', value: pendingReports[0].count, change: 'Awaiting action', color: '#9d4edd', icon: 'attendance' }
      ];
    } else if (userType === 'lecturer') {
      // Lecturer Dashboard Stats with real rating data
      const [classCount] = await db.execute(
        'SELECT COUNT(*) as count FROM classes WHERE lecturer_id = ?',
        [userId]
      );
      
      const [reportCount] = await db.execute(
        'SELECT COUNT(*) as count FROM reports WHERE lecturer_id = ?',
        [userId]
      );

      const [approvedReports] = await db.execute(
        'SELECT COUNT(*) as count FROM reports WHERE lecturer_id = ? AND status = "approved"',
        [userId]
      );

      // Get lecturer's average rating
      const [ratingResult] = await db.execute(
        'SELECT AVG(rating) as avg_rating, COUNT(*) as total_ratings FROM ratings WHERE lecturer_id = ?',
        [userId]
      );

      const avgRating = ratingResult[0].avg_rating ? parseFloat(ratingResult[0].avg_rating).toFixed(1) : '0.0';

      stats = [
        { title: 'Active Classes', value: classCount[0].count, change: 'This semester', color: '#00d4ff', icon: 'classes' },
        { title: 'Reports Submitted', value: reportCount[0].count, change: 'Total reports', color: '#00ff88', icon: 'reports' },
        { title: 'Approved Reports', value: approvedReports[0].count, change: 'Approved by PRL', color: '#ffd700', icon: 'attendance' },
        { title: 'Average Rating', value: `${avgRating}/5`, change: `${ratingResult[0].total_ratings} ratings`, color: '#9d4edd', icon: 'rating' }
      ];
    } else if (userType === 'student') {
      // Student Dashboard Stats
      const [courseCount] = await db.execute(
        'SELECT COUNT(*) as count FROM student_enrollments WHERE student_id = ?',
        [userId]
      );

      const [ratingCount] = await db.execute(
        'SELECT COUNT(*) as count FROM ratings WHERE student_id = ?',
        [userId]
      );

      stats = [
        { title: 'Enrolled Courses', value: courseCount[0].count, change: 'Current Semester', color: '#00d4ff', icon: 'courses' },
        { title: 'Ratings Given', value: ratingCount[0].count, change: 'Lecturers rated', color: '#00ff88', icon: 'rating' },
        { title: 'Pending Assignments', value: '2', change: 'Due soon', color: '#ffd700', icon: 'reports' },
        { title: 'Average Grade', value: '85%', change: 'Good standing', color: '#9d4edd', icon: 'performance' }
      ];
    }

    res.json({ success: true, stats });
  } catch (error) {
    console.error('Dashboard stats error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 5. Get available courses for rating (for students)
app.get('/api/student/rateable-courses', authenticateToken, async (req, res) => {
  try {
    const student_id = req.user.id;

    const [courses] = await db.execute(`
      SELECT 
        c.id,
        c.course_code,
        c.course_name,
        u.id as lecturer_id,
        u.name as lecturer_name,
        CASE 
          WHEN r.id IS NOT NULL THEN true 
          ELSE false 
        END as already_rated
      FROM student_enrollments se
      JOIN courses c ON se.course_id = c.id
      JOIN users u ON c.assigned_lecturer_id = u.id
      LEFT JOIN ratings r ON r.student_id = ? AND r.course_id = c.id AND r.lecturer_id = u.id
      WHERE se.student_id = ?
      ORDER BY c.course_name
    `, [student_id, student_id]);

    res.json({
      success: true,
      courses
    });

  } catch (error) {
    console.error('Get rateable courses error:', error);
    res.status(500).json({ error: 'Failed to fetch courses' });
  }
});

// 6. Lecturer Management Routes

// Create a new lecturer (PL only)
app.post('/api/lecturers', authenticateToken, async (req, res) => {
  try {
    const { employee_id, name, email, department, specialization } = req.body;
    const created_by = req.user.id;

    // Check if user is PL or PRL
    if (req.user.type !== 'pl' && req.user.type !== 'prl') {
      return res.status(403).json({ error: 'Only Program Leaders and PRLs can create lecturers' });
    }

    // Check if lecturer with this employee_id or email already exists
    const [existingLecturers] = await db.execute(
      'SELECT * FROM lecturers WHERE employee_id = ? OR email = ?',
      [employee_id, email]
    );

    if (existingLecturers.length > 0) {
      return res.status(400).json({ error: 'Lecturer with this employee ID or email already exists' });
    }

    // Check if user account with this email already exists
    const [existingUsers] = await db.execute(
      'SELECT * FROM users WHERE email = ?',
      [email]
    );

    if (existingUsers.length > 0) {
      return res.status(400).json({ error: 'User account with this email already exists' });
    }

    // Generate a default password for the lecturer
    const defaultPassword = 'lecturer123'; // In production, send email with temp password
    const hashedPassword = await bcrypt.hash(defaultPassword, 12);

    // Create user account first
    const [userResult] = await db.execute(
      'INSERT INTO users (name, email, password, user_type, employee_id, avatar, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())',
      [
        name,
        email,
        hashedPassword,
        'lecturer',
        employee_id,
        name.split(' ').map(n => n[0]).join('').toUpperCase()
      ]
    );

    const userId = userResult.insertId;

    // Create lecturer record
    const [lecturerResult] = await db.execute(
      'INSERT INTO lecturers (employee_id, name, email, department, specialization, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())',
      [employee_id, name, email, department, specialization || null, created_by]
    );

    // Get the created lecturer with user info
    const [lecturers] = await db.execute(`
      SELECT l.*, u.id as user_id, u.avatar
      FROM lecturers l
      JOIN users u ON l.email = u.email
      WHERE l.id = ?
    `, [lecturerResult.insertId]);

    const lecturer = lecturers[0];

    res.status(201).json({
      success: true,
      message: 'Lecturer created successfully',
      lecturer: {
        id: lecturer.id,
        employee_id: lecturer.employee_id,
        name: lecturer.name,
        email: lecturer.email,
        department: lecturer.department,
        specialization: lecturer.specialization,
        user_id: lecturer.user_id,
        avatar: lecturer.avatar,
        created_at: lecturer.created_at
      }
    });

  } catch (error) {
    console.error('Create lecturer error:', error);
    res.status(500).json({ error: 'Failed to create lecturer' });
  }
});

// Get all lecturers (for PL dashboard)
app.get('/api/lecturers', authenticateToken, async (req, res) => {
  try {
    const userType = req.user.type;
    const userId = req.user.id;

    let query;
    let params;

    if (userType === 'pl') {
      // PL can see lecturers they created
      query = 'SELECT l.*, u.id as user_id, u.avatar FROM lecturers l JOIN users u ON l.email = u.email WHERE l.created_by = ? ORDER BY l.created_at DESC';
      params = [userId];
    } else if (userType === 'student') {
      // Students can see all lecturers for rating
      query = 'SELECT l.*, u.id as user_id, u.avatar FROM lecturers l JOIN users u ON l.email = u.email ORDER BY l.name ASC';
      params = [];
    } else {
      // PRL and others can see all lecturers
      query = 'SELECT l.*, u.id as user_id, u.avatar FROM lecturers l JOIN users u ON l.email = u.email ORDER BY l.created_at DESC';
      params = [];
    }

    const [lecturers] = await db.execute(query, params);

    res.json({
      success: true,
      lecturers: lecturers.map(lecturer => ({
        id: lecturer.id,
        employee_id: lecturer.employee_id,
        name: lecturer.name,
        email: lecturer.email,
        department: lecturer.department,
        specialization: lecturer.specialization,
        user_id: lecturer.user_id,
        avatar: lecturer.avatar,
        created_at: lecturer.created_at
      }))
    });

  } catch (error) {
    console.error('Get lecturers error:', error);
    res.status(500).json({ error: 'Failed to fetch lecturers' });
  }
});

// Update lecturer
app.put('/api/lecturers/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, department, specialization } = req.body;
    const userType = req.user.type;
    const userId = req.user.id;

    // Check permissions
    if (userType !== 'pl' && userType !== 'prl') {
      return res.status(403).json({ error: 'Only Program Leaders and PRLs can update lecturers' });
    }

    // Check if lecturer exists and belongs to this PL
    const [existingLecturers] = await db.execute(
      'SELECT * FROM lecturers WHERE id = ? AND created_by = ?',
      [id, userId]
    );

    if (existingLecturers.length === 0) {
      return res.status(404).json({ error: 'Lecturer not found or access denied' });
    }

    // Update lecturer
    await db.execute(
      'UPDATE lecturers SET name = ?, email = ?, department = ?, specialization = ? WHERE id = ?',
      [name, email, department, specialization || null, id]
    );

    // Update user account if email changed
    if (email !== existingLecturers[0].email) {
      await db.execute(
        'UPDATE users SET name = ?, email = ? WHERE email = ?',
        [name, email, existingLecturers[0].email]
      );
    }

    res.json({
      success: true,
      message: 'Lecturer updated successfully'
    });

  } catch (error) {
    console.error('Update lecturer error:', error);
    res.status(500).json({ error: 'Failed to update lecturer' });
  }
});

// Delete lecturer
app.delete('/api/lecturers/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const userType = req.user.type;
    const userId = req.user.id;

    // Check permissions
    if (userType !== 'pl' && userType !== 'prl') {
      return res.status(403).json({ error: 'Only Program Leaders and PRLs can delete lecturers' });
    }

    // Check if lecturer exists and belongs to this PL
    const [existingLecturers] = await db.execute(
      'SELECT * FROM lecturers WHERE id = ? AND created_by = ?',
      [id, userId]
    );

    if (existingLecturers.length === 0) {
      return res.status(404).json({ error: 'Lecturer not found or access denied' });
    }

    // Delete lecturer (cascade will handle related records)
    await db.execute('DELETE FROM lecturers WHERE id = ?', [id]);

    res.json({
      success: true,
      message: 'Lecturer deleted successfully'
    });

  } catch (error) {
    console.error('Delete lecturer error:', error);
    res.status(500).json({ error: 'Failed to delete lecturer' });
  }
});

// Health check
app.get('/api/health', async (req, res) => {
  try {
    // Test database connection
    await db.execute('SELECT 1');

    res.json({
      success: true,
      message: 'LUCT Reporting System API is running',
      project: 'luct-reporting',
      database: 'connected',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'API is running but database connection failed',
      error: error.message
    });
  }
});

// Initialize database and start server
initializeDatabase().then(() => {
  app.listen(PORT, () => {
    console.log(`🚀 LUCT Reporting System Backend running on port ${PORT}`);
    console.log(`📊 Database: ${process.env.DB_NAME || 'luct_reporting'}`);
    console.log(`🔐 JWT Authentication: Enabled`);
    console.log(`⭐ Rating System: Integrated`);
    console.log(`🔗 Health check: http://localhost:${PORT}/api/health`);
  });
}).catch(error => {
  console.error('❌ Failed to initialize database:', error);
  process.exit(1);
});