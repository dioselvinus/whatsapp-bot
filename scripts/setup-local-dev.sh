#!/usr/bin/env bash
# Local Development Setup Script
# Automates the initial setup process for local development without Docker

set -eo pipefail

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Project root directory
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo -e "${BLUE}🚀 WhatsApp Bot Local Development Setup${NC}"
echo "======================================"

# Function to print colored output
log() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Check Node.js version
check_node() {
    if ! command_exists node; then
        error "Node.js is not installed. Please install Node.js 18.0.0 or higher."
        echo "Visit: https://nodejs.org/"
        exit 1
    fi

    NODE_VERSION=$(node --version | sed 's/v//')
    REQUIRED_VERSION="18.0.0"
    
    if ! node -e "process.exit(process.version.slice(1).split('.').map(n=>+n).reduce((a,b,i)=>a+b*Math.pow(1000,2-i)) >= '${REQUIRED_VERSION}'.split('.').map(n=>+n).reduce((a,b,i)=>a+b*Math.pow(1000,2-i)) ? 0 : 1)"; then
        error "Node.js version ${NODE_VERSION} is too old. Please install Node.js 18.0.0 or higher."
        exit 1
    fi

    log "Node.js version: ${NODE_VERSION} ✓"
}

# Check npm
check_npm() {
    if ! command_exists npm; then
        error "npm is not installed. Please install npm 8.0.0 or higher."
        exit 1
    fi

    NPM_VERSION=$(npm --version)
    log "npm version: ${NPM_VERSION} ✓"
}

# Install dependencies
install_dependencies() {
    log "Installing dependencies..."
    cd "$PROJECT_DIR"
    
    # Skip Puppeteer Chrome download initially to avoid issues
    PUPPETEER_SKIP_DOWNLOAD=true npm install
    
    if [ $? -eq 0 ]; then
        log "Dependencies installed successfully ✓"
    else
        error "Failed to install dependencies"
        exit 1
    fi
}

# Setup environment file
setup_env() {
    log "Setting up environment configuration..."
    
    if [ ! -f "$PROJECT_DIR/.env" ]; then
        cp "$PROJECT_DIR/.env.example" "$PROJECT_DIR/.env"
        log "Created .env file from .env.example ✓"
        
        # Basic local development modifications
        sed -i.bak 's/NODE_ENV=production/NODE_ENV=development/' "$PROJECT_DIR/.env"
        sed -i.bak 's/PUPPETEER_HEADLESS=true/PUPPETEER_HEADLESS=false/' "$PROJECT_DIR/.env"
        sed -i.bak 's/LOG_LEVEL=info/LOG_LEVEL=debug/' "$PROJECT_DIR/.env"
        sed -i.bak 's/API_AUTH_ENABLED=/API_AUTH_ENABLED=false/' "$PROJECT_DIR/.env"
        
        # Simple local MongoDB URI (no auth)
        echo "" >> "$PROJECT_DIR/.env"
        echo "# Local development overrides" >> "$PROJECT_DIR/.env"
        echo "MONGODB_URI=mongodb://localhost:27017/whatsapp_service" >> "$PROJECT_DIR/.env"
        
        rm "$PROJECT_DIR/.env.bak" 2>/dev/null || true
        
        warn "Please review and update the .env file with your specific configuration"
        warn "Important: Configure MONGODB_URI for your MongoDB setup"
    else
        warn ".env file already exists, skipping creation"
    fi
}

# Check MongoDB
check_mongodb() {
    log "Checking MongoDB availability..."
    
    if command_exists mongod; then
        log "MongoDB is installed locally ✓"
        
        # Try to connect to MongoDB
        if timeout 5 mongo --eval "db.adminCommand('ismaster')" >/dev/null 2>&1; then
            log "MongoDB is running locally ✓"
        else
            warn "MongoDB is installed but not running"
            echo "To start MongoDB:"
            echo "  - Linux: sudo systemctl start mongod"
            echo "  - macOS: brew services start mongodb/brew/mongodb-community"
            echo "  - Or use MongoDB Atlas (cloud) or Docker"
        fi
    else
        warn "MongoDB is not installed locally"
        echo "Options:"
        echo "  1. Install MongoDB locally:"
        echo "     - Ubuntu: sudo apt install mongodb-org"
        echo "     - macOS: brew install mongodb-community"
        echo "     - Windows: Download from mongodb.com"
        echo "  2. Use MongoDB Atlas (cloud): https://cloud.mongodb.com"
        echo "  3. Run MongoDB in Docker: docker run -d -p 27017:27017 mongo"
    fi
}

# Check Chrome/Chromium
check_chrome() {
    log "Checking Chrome/Chromium availability..."
    
    if command_exists google-chrome || command_exists chromium-browser || command_exists chromium; then
        log "Chrome/Chromium is available ✓"
    else
        warn "Chrome/Chromium not found"
        echo "Options:"
        echo "  1. Install system Chrome:"
        echo "     - Ubuntu: sudo apt install google-chrome-stable"
        echo "     - macOS: Download from google.com/chrome"
        echo "     - Windows: Download from google.com/chrome"
        echo "  2. Install Puppeteer Chrome: npm install puppeteer"
        echo "  3. Use headless mode (set PUPPETEER_HEADLESS=true in .env)"
    fi
}

# Build application
build_app() {
    log "Building the application..."
    cd "$PROJECT_DIR"
    
    npm run build
    
    if [ $? -eq 0 ]; then
        log "Application built successfully ✓"
    else
        error "Failed to build application"
        exit 1
    fi
}

# Final instructions
show_next_steps() {
    echo ""
    echo -e "${BLUE}🎉 Setup Complete!${NC}"
    echo "=================="
    echo ""
    echo "Next steps:"
    echo "1. Review and update .env file with your configuration"
    echo "2. Ensure MongoDB is running (locally, Atlas, or Docker)"
    echo "3. Install Chrome/Chromium if not available"
    echo "4. Start the development server:"
    echo ""
    echo -e "${GREEN}   npm run dev${NC}"
    echo ""
    echo "The application will be available at: http://localhost:3000"
    echo "API documentation: http://localhost:3000/docs"
    echo "Health check: http://localhost:3000/api/v1/health"
    echo ""
    echo "For detailed setup instructions, see: docs/LOCAL_DEVELOPMENT_GUIDE.md"
    echo ""
    echo "Troubleshooting:"
    echo "- MongoDB issues: Check connection string in .env"
    echo "- Chrome issues: Install system Chrome or run 'npm install puppeteer'"
    echo "- Port issues: Change PORT in .env if 3000 is busy"
}

# Main setup process
main() {
    echo "Starting local development setup..."
    echo ""
    
    check_node
    check_npm
    install_dependencies
    setup_env
    check_mongodb
    check_chrome
    build_app
    
    show_next_steps
}

# Run main function
main "$@"