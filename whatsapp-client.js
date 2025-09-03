const { Client, MessageMedia, LocalAuth } = require("whatsapp-web.js");

let qrBase64 = null;
let isClientConnected = false;

// Create a new client instance
const client = new Client({
  authStrategy: new LocalAuth({
    dataPath: "wa-session",
  }),
  puppeteer: {
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-extensions"],
  },
});

// When the client receives a QR code
client.on("qr", (qr) => (qrBase64 = qr));

client.on("authenticated", () => (isClientConnected = true));

client.on("disconnected", (state) => (isClientConnected = false));

// Initialize the client
client.initialize();

// function listener for getting last status
const getGenerateQR = () => qrBase64;
const getClientStatus = () => isClientConnected;

module.exports = { client, MessageMedia, getGenerateQR, getClientStatus };
