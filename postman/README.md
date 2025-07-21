# WhatsApp Private Messaging Service - Postman Collection

This directory contains a comprehensive Postman collection for testing the WhatsApp Private Messaging Service API, along with environment configurations for different deployment stages.

## 📁 Files Overview

```
postman/
├── WhatsApp-API-Collection.json           # Main Postman collection
├── environments/
│   ├── development.postman_environment.json  # Development environment
│   ├── production.postman_environment.json   # Production environment
│   └── testing.postman_environment.json      # Testing environment
└── README.md                               # This documentation
```

## 🚀 Quick Start

### 1. Import Collection
1. Open Postman
2. Click **Import** button
3. Select `WhatsApp-API-Collection.json`
4. The collection will be imported with all endpoints and test scripts

### 2. Import Environment
1. Go to **Environments** in Postman
2. Click **Import**
3. Select your desired environment file:
   - `development.postman_environment.json` for local development
   - `testing.postman_environment.json` for automated testing
   - `production.postman_environment.json` for production testing
4. Set the imported environment as active

### 3. Configure Variables
Update the following variables in your active environment:
- `apiKey`: Your actual API key
- `baseUrl`: Your server URL (if different from defaults)
- `testPhoneNumber`: A valid phone number for testing

## 📋 Collection Structure

### 🏥 Health
- **Health Check**: Verify service status and dependencies

### 👥 Sessions
- **List Sessions**: Get all active WhatsApp sessions
- **Create Session**: Initialize a new WhatsApp session
- **Get Session Details**: Retrieve session information
- **Get Session QR Code**: Get QR code for WhatsApp authentication
- **Delete Session**: Terminate and clean up a session

### 💬 Messages
- **Send Message**: General message sending endpoint
- **Send OTP Message**: Specialized OTP delivery with dynamic code generation
- **Send Notification**: Account notifications and alerts
- **Get Message History**: Retrieve message history with filtering

## 🔧 Advanced Features

### Dynamic Data Generation
The collection includes pre-request scripts that automatically generate:
- **Unique Session IDs**: Using timestamps and GUIDs
- **Random OTP Codes**: 6-digit verification codes
- **Dynamic Variables**: Automatic variable management

### Test Automation
Each request includes comprehensive test scripts that validate:
- ✅ HTTP status codes
- ✅ Response structure and required fields
- ✅ Business logic (e.g., session states, message statuses)
- ✅ Variable extraction for chaining requests

### Environment Management
Three pre-configured environments for different use cases:

#### 🛠️ Development Environment
- Local server (`localhost:3000`)
- Development API keys
- Safe for frequent testing

#### 🧪 Testing Environment
- Automated testing configurations
- Dynamic session IDs
- Mock phone numbers

#### 🚀 Production Environment
- Production server URLs
- Production API keys
- **Use with caution**

## 🔄 Typical Workflow

### 1. Basic Health Check
```
GET /health
```
Verify the service is running and all dependencies are healthy.

### 2. Session Management
```
POST /sessions          # Create new session
GET /sessions/{id}/qr   # Get QR code for WhatsApp authentication
GET /sessions/{id}      # Monitor session status
```

### 3. Message Sending
```
POST /messages/send     # Send OTP or notification
GET /messages/history/{sessionId}  # Check delivery status
```

### 4. Cleanup
```
DELETE /sessions/{id}   # Clean up when done
```

## 🧪 Testing Scenarios

### OTP Delivery Flow
1. **Create Session** → Get `sessionId`
2. **Get QR Code** → Scan with WhatsApp
3. **Send OTP Message** → Deliver verification code
4. **Check Message History** → Verify delivery

### Multi-Session Testing
1. **List Sessions** → Check current sessions
2. **Create Multiple Sessions** → Test concurrent handling
3. **Send Messages** → Test load distribution
4. **Clean Up** → Remove test sessions

### Error Handling
- Test with invalid session IDs
- Test with malformed phone numbers
- Test rate limiting scenarios
- Test authentication failures

## 🔐 Security Best Practices

### API Key Management
- ⚠️ **Never commit real API keys** to version control
- 🔄 **Rotate keys regularly** in production
- 🏷️ **Use descriptive names** for different environments
- 🔒 **Limit key permissions** where possible

### Phone Number Safety
- 📱 **Use test numbers** in development/testing
- 🚫 **Avoid real numbers** in automated tests
- 📋 **Document approved test numbers** for your team

### Environment Isolation
- 🏠 **Keep environments separate** (dev/test/prod)
- 🔄 **Use different API keys** per environment
- 📊 **Monitor usage** in production environment

## 🛠️ Customization

### Adding New Requests
1. Right-click on appropriate folder (Health/Sessions/Messages)
2. Select "Add Request"
3. Configure method, URL, headers, and body
4. Add test scripts for validation

### Modifying Test Scripts
Test scripts use Postman's test framework:
```javascript
pm.test('Description', function () {
    pm.response.to.have.status(200);
    pm.expect(responseJson.field).to.exist;
});
```

### Custom Variables
Add environment-specific variables:
```json
{
  "key": "customVariable",
  "value": "customValue",
  "description": "Description of custom variable"
}
```

## 🐛 Troubleshooting

### Common Issues

#### Authentication Errors (401)
- ✅ Check `apiKey` variable is set correctly
- ✅ Verify API key is valid and not expired
- ✅ Ensure correct header format (`X-API-Key`)

#### Connection Errors
- ✅ Verify `baseUrl` points to correct server
- ✅ Check if service is running (`/health` endpoint)
- ✅ Confirm network connectivity

#### Session Issues
- ✅ Ensure session exists before using
- ✅ Check session status (may need QR scan)
- ✅ Verify session hasn't expired

#### Message Delivery Issues
- ✅ Validate phone number format
- ✅ Check session is authenticated
- ✅ Monitor message history for status updates

### Debug Tips
1. **Enable Postman Console** to see detailed request/response logs
2. **Use Environment Variables** tab to check current values
3. **Check Pre-request Scripts** for dynamic data generation
4. **Review Test Results** tab for detailed validation results

## 📊 Collection Statistics

- **Total Requests**: 11 endpoints
- **Folders**: 3 (Health, Sessions, Messages)
- **Test Scripts**: 25+ validation tests
- **Dynamic Variables**: 5+ auto-generated values
- **Environments**: 3 pre-configured setups

## 🔄 Updates & Maintenance

This collection is generated from the OpenAPI specification and should be updated when:
- ✅ New endpoints are added to the API
- ✅ Request/response schemas change
- ✅ Authentication methods are updated
- ✅ New testing scenarios are identified

---

**Happy Testing! 🚀**

For questions or issues, please refer to the main API documentation or contact the development team.
