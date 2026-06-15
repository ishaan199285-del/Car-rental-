const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();

// Configurations
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';
const SHARED_DIR = '/home/team/shared';
const SHARED_LEADS_FILE = path.join(SHARED_DIR, 'leads.json');
const LOCAL_DB_FILE = path.join(__dirname, 'leads.db');

const app = express();

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Serve static files from the public folder
app.use(express.static(path.join(__dirname, 'public')));

// Initialize SQLite Database
const db = new sqlite3.Database(LOCAL_DB_FILE, (err) => {
  if (err) {
    console.error('Failed to open database:', err.message);
  } else {
    console.log('Connected to local leads.db SQLite database.');
    db.run(`CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      business_name TEXT NOT NULL,
      business_type TEXT,
      email TEXT NOT NULL,
      phone TEXT,
      challenge TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
  }
});

// Helper to write lead to shared team location
function saveLeadToSharedFile(newLead) {
  try {
    // Ensure shared directory exists
    if (!fs.existsSync(SHARED_DIR)) {
      fs.mkdirSync(SHARED_DIR, { recursive: true });
    }

    let leads = [];
    if (fs.existsSync(SHARED_LEADS_FILE)) {
      const fileContent = fs.readFileSync(SHARED_LEADS_FILE, 'utf8');
      try {
        leads = JSON.parse(fileContent);
      } catch (e) {
        console.error('Error parsing shared leads.json, resetting:', e.message);
        leads = [];
      }
    }

    leads.push({
      ...newLead,
      timestamp: new Date().toISOString()
    });

    fs.writeFileSync(SHARED_LEADS_FILE, JSON.stringify(leads, null, 2), 'utf8');
    console.log('Successfully synchronized lead to team shared folder:', SHARED_LEADS_FILE);
  } catch (err) {
    console.error('Failed to write to shared file:', err.message);
  }
}

// Contact Form API Endpoint
app.post('/api/contact', (req, res) => {
  const { name, business_name, business_type, email, phone, challenge } = req.body;

  // Validation
  if (!name || !business_name || !email) {
    return res.status(400).json({ error: 'Missing required fields (Name, Business Name, Email).' });
  }

  // Insert into local DB
  const query = `INSERT INTO leads (name, business_name, business_type, email, phone, challenge) VALUES (?, ?, ?, ?, ?, ?)`;
  db.run(query, [name, business_name, business_type, email, phone, challenge], function (err) {
    if (err) {
      console.error('Failed to save lead to SQLite:', err.message);
      return res.status(500).json({ error: 'Database error. Please try again later.' });
    }

    const leadId = this.lastID;
    const newLead = {
      id: leadId,
      name,
      business_name,
      business_type,
      email,
      phone,
      challenge
    };

    // Sync to shared JSON so Sales/Lead agents can see it instantly
    saveLeadToSharedFile(newLead);

    return res.status(201).json({
      success: true,
      message: 'Thank you for your interest! We will reach out to you within 24 hours.',
      leadId
    });
  });
});

// Health check and metrics for lead-tracking
app.get('/api/leads', (req, res) => {
  db.all('SELECT * FROM leads ORDER BY created_at DESC', [], (err, rows) => {
    if (err) {
      console.error('Failed to fetch leads:', err.message);
      return res.status(500).json({ error: 'Database error.' });
    }
    return res.json({ count: rows.length, leads: rows });
  });
});

// Fallback catch-all middleware for SPA (immune to path-to-regexp bugs)
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start the server
const server = app.listen(PORT, HOST, () => {
  console.log(`=========================================`);
  console.log(` NeuralEdge AI Website is Live!`);
  console.log(` Bound to: http://${HOST}:${PORT}`);
  console.log(` Public URL: (Port 3000 mapping is active)`);
  console.log(`=========================================`);
});

// Clean shutdown
process.on('SIGINT', () => {
  db.close((err) => {
    if (err) {
      console.error('Error closing SQLite DB:', err.message);
    } else {
      console.log('SQLite DB connection closed.');
    }
    server.close(() => {
      console.log('Server stopped.');
      process.exit(0);
    });
  });
});
