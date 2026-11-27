// Local development entry point. In production Vercel runs api/index.js
// as a serverless function and serves public/ as static files.
require('dotenv').config();

const path = require('path');
const express = require('express');
const app = require('./api/index.js');

app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Brainy Buddy running at http://localhost:${PORT}`);
});
