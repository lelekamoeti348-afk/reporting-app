// routes/lecturers.js
const express = require('express');
const router = express.Router();
const Lecturer = require('../models/Lecturer');

// Create new lecturer
router.post('/', async (req, res) => {
  try {
    const { name, email, department, employeeId, phone, specialization } = req.body;

    // Check for duplicates
    const existingLecturer = await Lecturer.findOne({
      $or: [{ email }, { employeeId }]
    });

    if (existingLecturer) {
      return res.status(400).json({
        success: false,
        message: 'Lecturer with this email or employee ID already exists'
      });
    }

    // Create new lecturer
    const lecturer = new Lecturer({
      name,
      email,
      department,
      employeeId,
      phone,
      specialization,
      overallRating: 0,
      totalRatings: 0,
      isActive: true
    });

    await lecturer.save();

    res.status(201).json({
      success: true,
      message: 'Lecturer created successfully',
      data: lecturer
    });
  } catch (error) {
    console.error('Error creating lecturer:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

// Get all lecturers for rating
router.get('/', async (req, res) => {
  try {
    const lecturers = await Lecturer.find({ isActive: true })
      .select('name department overallRating totalRatings avatarColor')
      .sort({ name: 1 });

    res.json({
      success: true,
      data: lecturers
    });
  } catch (error) {
    console.error('Error fetching lecturers:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

module.exports = router;