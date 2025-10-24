const db = require('../server/db');

// Create a new report
exports.createReport = (req, res) => {
  const {
    course_id,
    course_name,
    class_name,
    week_of_reporting,
    date_of_lecture,
    topic_taught,
    learning_outcomes,
    students_present,
    total_students,
    venue,
    lecture_time,
    lecturer_id
  } = req.body;

  const query = `
    INSERT INTO reports (
      course_id, course_name, class_name, week_of_reporting,
      date_of_lecture, topic_taught, learning_outcomes,
      students_present, total_students, venue, lecture_time, lecturer_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  const values = [
    course_id, course_name, class_name, week_of_reporting,
    date_of_lecture, topic_taught, learning_outcomes,
    students_present, total_students, venue, lecture_time, lecturer_id
  ];

  db.query(query, values, (err, result) => {
    if (err) return res.status(500).json({ error: 'Database error', details: err });
    res.status(201).json({ message: 'Report submitted successfully', reportId: result.insertId });
  });
};

// Fetch reports submitted by a specific lecturer
exports.getReportsByLecturer = (req, res) => {
  const lecturerId = req.params.lecturerId;

  const query = `
    SELECT * FROM reports
    WHERE lecturer_id = ?
    ORDER BY week_of_reporting DESC
  `;

  db.query(query, [lecturerId], (err, results) => {
    if (err) return res.status(500).json({ error: 'Database error', details: err });
    res.json(results);
  });
};

// Fetch reports for PRL by stream
exports.getReportsByStream = (req, res) => {
  const streamId = req.params.streamId;

  const query = `
    SELECT r.*, u.username AS lecturer_name
    FROM reports r
    JOIN users u ON r.lecturer_id = u.id
    WHERE r.stream_id = ?
  `;

  db.query(query, [streamId], (err, results) => {
    if (err) return res.status(500).json({ error: 'Database error', details: err });
    res.json(results);
  });
};

// Add PRL feedback
exports.addPRLFeedback = (req, res) => {
  const { reportId } = req.params;
  const { feedback } = req.body;

  db.query('UPDATE reports SET prl_feedback = ? WHERE id = ?', [feedback, reportId], (err) => {
    if (err) return res.status(500).json({ error: 'Database error', details: err });
    res.json({ message: 'Feedback added successfully' });
  });
};

// Add PL note
exports.addPLNote = (req, res) => {
  const { reportId } = req.params;
  const { note } = req.body;

  db.query('UPDATE reports SET pl_note = ? WHERE id = ?', [note, reportId], (err) => {
    if (err) return res.status(500).json({ error: 'Database error', details: err });
    res.json({ message: 'Note added successfully' });
  });
};
