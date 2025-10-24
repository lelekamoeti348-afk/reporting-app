// models/Lecturer.js
const mongoose = require('mongoose');

const lecturerSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true
  },
  employeeId: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  department: {
    type: String,
    required: true,
    trim: true
  },
  phone: {
    type: String,
    trim: true
  },
  specialization: {
    type: String,
    trim: true
  },
  overallRating: {
    type: Number,
    default: 0,
    min: 0,
    max: 5
  },
  totalRatings: {
    type: Number,
    default: 0
  },
  avatarColor: {
    type: String,
    default: '#3498db'
  },
  isActive: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true
});

// Generate avatar color based on name
lecturerSchema.pre('save', function(next) {
  if (!this.avatarColor) {
    const colors = ['#00d4ff', '#00ff88', '#ffd700', '#9d4edd', '#ff6b6b', '#00b894'];
    const index = this.name.length % colors.length;
    this.avatarColor = colors[index];
  }
  next();
});

module.exports = mongoose.model('Lecturer', lecturerSchema);