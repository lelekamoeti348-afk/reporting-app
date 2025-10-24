const jwt = require('jsonwebtoken');

// Use environment variable for security in production
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

/**
 * Middleware to verify JWT token and attach user info to request
 */
function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Missing or invalid token' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded; // Attach decoded user info to request
    next();
  } catch (err) {
    console.error('❌ Token verification failed:', err);
    return res.status(403).json({ success: false, message: 'Invalid or expired token' });
  }
}

/**
 * Middleware to restrict access by user role(s)
 * @param {string|string[]} role - Required role or array of roles
 */
function authorizeRole(role) {
  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return res.status(403).json({ success: false, message: 'Access denied: no user role found' });
    }

    const allowed = Array.isArray(role) ? role : [role];
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Access denied: insufficient permissions' });
    }

    next();
  };
}

module.exports = {
  verifyToken,
  authorizeRole
};

