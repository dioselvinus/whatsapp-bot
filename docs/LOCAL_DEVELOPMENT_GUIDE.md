# Local Development Setup Guide

This guide provides comprehensive instructions for running the WhatsApp Private Messaging Service locally without Docker.

## Prerequisites

### System Requirements
- **Node.js**: Version 18.0.0 or higher
- **npm**: Version 8.0.0 or higher
- **MongoDB**: Version 4.4 or higher
- **Git**: For cloning the repository

### Additional Requirements for WhatsApp Integration
- **Chrome/Chromium**: Required for Puppeteer to control WhatsApp Web
- **Display**: For development, you may need a display server (or Xvfb for headless)

## Quick Start

### 1. Clone and Install Dependencies

```bash
# Clone the repository
git clone https://github.com/dioselvinus/whatsapp-bot.git
cd whatsapp-bot

# Install dependencies (skip Puppeteer Chrome download initially)
PUPPETEER_SKIP_DOWNLOAD=true npm install
```

### 2. Set Up Environment Configuration

```bash
# Copy the example environment file
cp .env.example .env

# Edit the .env file with your local configuration
nano .env  # or use your preferred editor
```

### 3. Configure for Local Development

Edit your `.env` file with these key changes for local development:

```bash
# Application Configuration
NODE_ENV=development
PORT=3000

# Database Configuration (adjust based on your MongoDB setup)
MONGO_ROOT_USER=admin
MONGO_ROOT_PASSWORD=your_password_here
MONGO_DB_NAME=whatsapp_service
# For local MongoDB without authentication:
MONGODB_URI=mongodb://localhost:27017/whatsapp_service
# For local MongoDB with authentication:
# MONGODB_URI=mongodb://admin:your_password_here@localhost:27017/whatsapp_service?authSource=admin

# Security Configuration
API_KEY=your-local-api-key-here
API_AUTH_ENABLED=false  # Set to false for local development, true for production

# CORS Configuration
CORS_ORIGINS=http://localhost:3000,http://localhost:3005
CORS_ALLOW_CREDENTIALS=true

# Puppeteer Configuration
PUPPETEER_HEADLESS=false  # Set to false to see the browser during development
# Chrome executable path (adjust based on your system)
# PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome  # Linux
# PUPPETEER_EXECUTABLE_PATH=/Applications/Google Chrome.app/Contents/MacOS/Google Chrome  # macOS
# PUPPETEER_EXECUTABLE_PATH=C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe  # Windows

# Logging
LOG_LEVEL=debug  # More verbose logging for development
```

### 4. Set Up MongoDB

Choose one option based on your preference:

#### Option A: Local MongoDB Installation

**Ubuntu/Debian:**
```bash
# Install MongoDB
sudo apt update
sudo apt install -y mongodb-org

# Start MongoDB service
sudo systemctl start mongod
sudo systemctl enable mongod

# Verify MongoDB is running
sudo systemctl status mongod
```

**macOS (using Homebrew):**
```bash
# Install MongoDB
brew tap mongodb/brew
brew install mongodb-community

# Start MongoDB service
brew services start mongodb/brew/mongodb-community

# Or start manually
mongod --config /usr/local/etc/mongod.conf --fork
```

**Windows:**
Download and install MongoDB from the official website: https://www.mongodb.com/try/download/community

#### Option B: MongoDB Atlas (Cloud)

1. Create a free MongoDB Atlas account at https://cloud.mongodb.com
2. Create a new cluster
3. Get your connection string
4. Update your `.env` file:
```bash
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/whatsapp_service?retryWrites=true&w=majority
```

#### Option C: MongoDB in Docker (if you prefer containerized DB only)

```bash
# Run MongoDB container only
docker run -d --name mongodb -p 27017:27017 -e MONGO_INITDB_ROOT_USERNAME=admin -e MONGO_INITDB_ROOT_PASSWORD=your_password_here mongo:latest

# Update .env with:
MONGODB_URI=mongodb://admin:your_password_here@localhost:27017/whatsapp_service?authSource=admin
```

### 5. Install and Configure Chrome/Puppeteer

#### Option A: Use System Chrome

Most reliable option - install Chrome on your system:

**Ubuntu/Debian:**
```bash
wget -q -O - https://dl.google.com/linux/linux_signing_key.pub | sudo apt-key add -
echo "deb [arch=amd64] http://dl.google.com/linux/chrome/deb/ stable main" | sudo tee /etc/apt/sources.list.d/google-chrome.list
sudo apt update
sudo apt install -y google-chrome-stable

# Update .env file:
# PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome
```

**macOS:**
Download and install Chrome from: https://www.google.com/chrome/

**Windows:**
Download and install Chrome from: https://www.google.com/chrome/

#### Option B: Install Puppeteer Chrome

```bash
# Install Puppeteer with Chrome
npm install puppeteer

# Or reinstall if you used PUPPETEER_SKIP_DOWNLOAD before
npm rebuild puppeteer
```

### 6. Build and Start the Application

```bash
# Build the TypeScript application
npm run build

# Start in development mode (with hot reloading)
npm run dev

# Or start the built application
npm start
```

### 7. Verify the Setup

1. **Check the application is running:**
   - Open http://localhost:3000/api/v1/health in your browser
   - You should see a health check response

2. **Check the API documentation:**
   - Open http://localhost:3000/docs in your browser
   - You should see the Swagger UI with API documentation

3. **Check the logs:**
   - The application logs will show database connection status
   - Look for "Server running on port 3000" message

## Development Workflow

### Running Tests

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run tests with coverage
npm run test:coverage
```

### Code Quality

```bash
# Lint the code
npm run lint

# Fix linting issues
npm run lint:fix

# Format code
npm run lint:format

# Type checking
npm run type-check

# Run all quality checks
npm run quality:check
```

### Debugging

#### Development Mode with Debugging
```bash
# Start with debugging enabled
npm run dev:debug

# The application will be available with debug port 9229
# Connect your debugger to localhost:9229
```

#### Using Chrome DevTools
1. Start the application with debugging: `npm run dev:debug`
2. Open Chrome and go to `chrome://inspect`
3. Click "Open dedicated DevTools for Node"

## Troubleshooting

### Common Issues and Solutions

#### 1. MongoDB Connection Issues

**Problem:** `MongoServerError: Authentication failed`
**Solution:**
```bash
# Check your MongoDB authentication settings
# For local MongoDB without auth, use:
MONGODB_URI=mongodb://localhost:27017/whatsapp_service

# For MongoDB with auth, ensure correct credentials:
MONGODB_URI=mongodb://admin:password@localhost:27017/whatsapp_service?authSource=admin
```

#### 2. Puppeteer/Chrome Issues

**Problem:** `Error: Failed to launch the browser process`
**Solutions:**
```bash
# Option 1: Install system Chrome and specify path
# Ubuntu/Debian
sudo apt install google-chrome-stable
# Update .env: PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome

# Option 2: Install Puppeteer Chrome
npm install puppeteer

# Option 3: Use headless mode
# Update .env: PUPPETEER_HEADLESS=true
```

#### 3. Port Already in Use

**Problem:** `EADDRINUSE: address already in use :::3000`
**Solution:**
```bash
# Find and kill the process using port 3000
sudo lsof -i :3000
sudo kill -9 <PID>

# Or use a different port in .env
PORT=3001
```

#### 4. Permission Issues (Linux/macOS)

**Problem:** Permission denied errors
**Solution:**
```bash
# Fix npm permissions
sudo chown -R $(whoami) ~/.npm
sudo chown -R $(whoami) /usr/local/lib/node_modules

# Or use nvm to manage Node.js versions
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash
nvm install node
```

#### 5. Build Errors

**Problem:** TypeScript compilation errors
**Solution:**
```bash
# Clean and rebuild
npm run clean
npm run build

# Check TypeScript configuration
npm run type-check
```

### Environment-Specific Notes

#### Linux (Ubuntu/Debian)
```bash
# Install additional dependencies for Puppeteer
sudo apt install -y gconf-service libasound2 libatk1.0-0 libc6 libcairo2 libcups2 libdbus-1-3 libexpat1 libfontconfig1 libgcc1 libgconf-2-4 libgdk-pixbuf2.0-0 libglib2.0-0 libgtk-3-0 libnspr4 libpango-1.0-0 libpangocairo-1.0-0 libstdc++6 libx11-6 libx11-xcb1 libxcb1 libxcomposite1 libxcursor1 libxdamage1 libxext6 libxfixes3 libxi6 libxrandr2 libxrender1 libxss1 libxtst6 ca-certificates fonts-liberation libappindicator1 libnss3 lsb-release xdg-utils wget
```

#### macOS
```bash
# Install Xcode command line tools if needed
xcode-select --install

# Use Homebrew for dependencies
brew install node mongodb-community
```

#### Windows
```bash
# Use Windows Subsystem for Linux (WSL) for better compatibility
# Or install Node.js and MongoDB for Windows directly
```

## Production Considerations

When deploying to production, consider:

1. **Environment Variables:**
   - Set `NODE_ENV=production`
   - Set `PUPPETEER_HEADLESS=true`
   - Configure proper `API_KEY` and `API_AUTH_ENABLED=true`
   - Use secure MongoDB connection strings

2. **Process Management:**
   - Use PM2 or similar process manager
   - Configure proper logging
   - Set up monitoring and health checks

3. **Security:**
   - Configure proper CORS origins
   - Use HTTPS
   - Secure MongoDB with authentication
   - Regular security updates

## Alternative: Hybrid Approach (Database in Docker, App Local)

If you prefer to run only the database in Docker while running the application locally:

```bash
# Start only MongoDB in Docker
docker-compose up mongodb -d

# Update .env file for Docker MongoDB
MONGODB_URI=mongodb://admin:secure_password_change_me@localhost:27017/whatsapp_service?authSource=admin

# Run the application locally
npm run dev
```

## Support

If you encounter issues not covered in this guide:

1. Check the main [README.md](../README.md) for general information
2. Review the [Docker deployment guide](deployment/DOCKER_DEPLOYMENT_GUIDE.md) for comparison
3. Check existing issues in the GitHub repository
4. Create a new issue with detailed error information and your system configuration