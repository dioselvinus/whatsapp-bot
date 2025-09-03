const { app, upload } = require("./app");
const {
  client,
  MessageMedia,
  getGenerateQR,
  getClientStatus,
} = require("./whatsapp-client");
const puppeteer = require("puppeteer");
var QRCode = require("qrcode");

app.get("/", (req, res) => {
  res.send("it's works!");
});

// Endpoint to send a message
app.post("/send-message", upload.single("image"), async (req, res) => {
  const { number, message } = req.body;

  // validating required params
  if (!number || !message) {
    return res.status(400).json({ error: "Number and message are required" });
  }

  try {
    const chatId = `${number}@s.whatsapp.net`;

    // when message need to send image
    if (req.file && req.file.size > 0) {
      const media = MessageMedia.fromFilePath(req.file.path);
      await client.sendMessage(chatId, media, { caption: message });
    } else {
      await client.sendMessage(chatId, message);
    }

    res.status(200).json({ success: "Message sent successfully!" });
  } catch (error) {
    console.error("Error sending message:", error);
    process.exit(1);
  }
});

app.get("/get-qr", async (req, res) => {
  const qrBase64 = getGenerateQR();
  let response = {};

  if (getClientStatus()) {
    response = {
      success: false,
      message: `Client has been connected`,
    };
  } else {
    if (!qrBase64) {
      response = {
        success: false,
        message: `QR is not ready yet`,
      };
    } else {
      response = {
        success: true,
        data: await QRCode.toDataURL(getGenerateQR()),
      };
    }
  }

  res.send(response);
});

app.get("/get-status", async (req, res) => {
  res.send({
    success: true,
    connected: getClientStatus(),
  });
});

app.post("/ip-map", async (req, res) => {
  const { lat, long } = req.body;
  let { dest } = req.body;

  if (!dest) dest = `${__dirname}/uploads`;

  try {
    const browser = await puppeteer.launch();
    const page = await browser.newPage();

    // HTML content with Leaflet map, centered at given lat/long
    const htmlContent = `
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <title>Map Screenshot</title>
            <link rel="stylesheet" href="https://unpkg.com/leaflet@1.7.1/dist/leaflet.css" />
            <style>
                #map { width: 600px; height: 400px; }
                body, html { margin: 0; padding: 0; }
            </style>
        </head>
        <body>
            <div id="map"></div>
            <script src="https://unpkg.com/leaflet@1.7.1/dist/leaflet.js"></script>
            <script>
                const map = L.map('map', {zoomControl: false}).setView([${lat}, ${long}], 15);
                L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);
                L.marker([${lat}, ${long}]).addTo(map);
            </script>
        </body>
        </html>
    `;

    await page.setContent(htmlContent);
    await page.setViewport({ width: 600, height: 400 });

    // Custom wait function
    const waitFor = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    // Wait a moment for map tiles to load
    await waitFor(2000);

    // Capture screenshot as base64
    const fileName = `${Date.now()}_map.jpg`;
    const pathFile = `${dest}/${fileName}`;

    await page.screenshot({
      path: pathFile, // Output file name
      type: "jpeg", // Specify JPEG format
      quality: 80,
    });

    await browser.close();

    res.status(200).json({ success: pathFile });
  } catch (error) {
    console.error("Error sending message:", error);
    process.exit(1);
  }
});
