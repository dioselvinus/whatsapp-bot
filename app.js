const express = require("express");
const multer = require("multer");

const app = express();
const port = 3000;

// Set up Express to handle form submissions
app.use(express.urlencoded({ extended: true }));

// Set up multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "./uploads");
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + "-" + file.originalname);
  },
});

const upload = multer({ storage: storage });

app.listen(port, () => {
  console.log(`WhatsApp service listening on port ${port}`);
});

module.exports = { app, upload };
