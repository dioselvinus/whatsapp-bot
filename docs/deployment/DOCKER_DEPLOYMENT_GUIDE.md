# Docker Deployment Guide - Enhanced WhatsApp Private Messaging Service

## 🚀 Overview

This project now features enterprise-grade Docker infrastructure with comprehensive monitoring, security hardening, and operational automation. The enhanced setup includes:

- **Multi-stage production-optimized Docker build**
- **Complete monitoring stack (Prometheus, Grafana, Elasticsearch, Kibana)**
- **Security hardening with non-root execution and rate limiting**
- **Automated backup and health monitoring**
- **Zero-downtime deployment capabilities**
- **Nginx reverse proxy with SSL/TLS support**

## 📋 Prerequisites

- Docker Engine 20.10+ and Docker Compose v2.0+
- At least 4GB RAM and 20GB disk space
- (Optional) AWS CLI for S3 backups
- (Optional) SSL certificates for production deployment

## 🛠️ Quick Start

### Development Environment

```bash
# Start development environment
npm run docker:dev

# Monitor logs
npm run docker:logs

# Health check
npm run docker:health
```

### Production Deployment

```bash
# Deploy to production
./scripts/deploy.sh production

# Or using npm scripts
npm run docker:deploy:prod
```

## 🏗️ Architecture Components

### Core Services
- **WhatsApp Service**: Main application with 80+ configuration options
- **MongoDB**: Primary database with replica set support
- **Redis**: Caching and session storage

### Monitoring Stack
- **Prometheus**: Metrics collection and alerting
- **Grafana**: Data visualization and dashboards
- **Elasticsearch**: Log aggregation and search
- **Kibana**: Log analysis and visualization

### Infrastructure
- **Nginx**: Reverse proxy with rate limiting and SSL
- **Backup Service**: Automated MongoDB and Redis backups
- **Health Monitor**: Multi-tier service health checks

## 🔧 Configuration

### Environment Variables

Create `.env` file based on `.env.example`:

```bash
# Copy and customize environment configuration
cp .env.example .env

# Edit with your settings
nano .env
```

Key configuration sections:
- **Application Settings**: Port, session management, webhook URLs
- **Database Configuration**: MongoDB connection and replica sets
- **Security Settings**: Rate limiting, CORS, authentication
- **Monitoring**: Prometheus metrics and health checks
- **Backup Configuration**: S3 settings and retention policies

### SSL/TLS Configuration

For production deployment with SSL:

```bash
# Place certificates in nginx/ssl/
mkdir -p nginx/ssl
cp your-domain.crt nginx/ssl/
cp your-domain.key nginx/ssl/

# Update nginx configuration
vim nginx/nginx.conf
```

## 📊 Monitoring and Observability

### Access Dashboards

- **Application**: http://localhost (or your domain)
- **Grafana**: http://localhost:3001 (admin/admin)
- **Prometheus**: http://localhost:9090
- **Kibana**: http://localhost:5601

### Pre-configured Dashboards

1. **WhatsApp Service Metrics**: Request rates, response times, error rates
2. **Infrastructure Monitoring**: CPU, memory, disk usage
3. **Database Performance**: MongoDB and Redis metrics
4. **Security Dashboard**: Rate limiting and failed requests

### Alerting Rules

Automatic alerts for:
- Service downtime
- High error rates (>5%)
- Resource exhaustion (>80% usage)
- Database connection issues
- Failed backups

## 🔒 Security Features

### Container Security
- Non-root user execution
- Read-only file systems
- Minimal attack surface with Alpine Linux
- Security-hardened Dockerfile

### Network Security
- Rate limiting (100 requests/minute per IP)
- CORS configuration
- Security headers (HSTS, CSP, X-Frame-Options)
- SSL/TLS encryption

### Access Control
- Service-to-service authentication
- Encrypted database connections
- Secure secret management

## 💾 Backup and Recovery

### Automated Backups

Backups run daily at 2 AM UTC and include:
- MongoDB collections with compression
- Redis data snapshots
- Application logs
- Configuration files

### Manual Backup

```bash
# Run immediate backup
./scripts/backup.sh

# Restore from backup
./scripts/restore.sh backup-filename.tar.gz
```

### S3 Integration

Configure AWS credentials for automatic S3 uploads:

```bash
# Set in .env file
AWS_ACCESS_KEY_ID=your-key
AWS_SECRET_ACCESS_KEY=your-secret
AWS_REGION=us-east-1
S3_BUCKET=your-backup-bucket
```

## 🏥 Health Monitoring

### Health Check Endpoints

- **Application**: `GET /health`
- **Detailed Health**: `GET /health/detailed`
- **Ready Check**: `GET /ready`

### Automated Health Monitoring

The health check script runs every 5 minutes and validates:
- Application responsiveness
- Database connectivity
- Redis availability
- Disk space usage
- Memory consumption

### Health Check Alerts

Automatic notifications for:
- Service failures
- Database disconnections
- High resource usage
- Failed health checks

## 🚀 Deployment Strategies

### Zero-Downtime Deployment

```bash
# Rolling update with health checks
./scripts/deploy.sh production --rolling

# Blue-green deployment
./scripts/deploy.sh production --blue-green
```

### Environment Management

```bash
# Deploy to staging
./scripts/deploy.sh staging

# Deploy to production
./scripts/deploy.sh production

# Rollback deployment
./scripts/deploy.sh rollback
```

## 📈 Performance Optimization

### Resource Allocation

Configured for optimal performance:
- **WhatsApp Service**: 2GB RAM, 2 CPU cores
- **MongoDB**: 1GB RAM, 1 CPU core
- **Redis**: 512MB RAM
- **Monitoring Stack**: 2GB RAM total

### Caching Strategy

- Redis for session storage
- Browser caching for static assets
- Database query result caching
- CDN integration ready

### Auto-scaling

Horizontal scaling support:
- Load balancer ready
- Stateless application design
- Shared session storage
- Database clustering support

## 🛡️ Troubleshooting

### Common Issues

1. **Port Conflicts**: Ensure ports 80, 443, 3001, 9090, 5601 are available
2. **Memory Issues**: Increase Docker memory limit (4GB recommended)
3. **Permission Errors**: Check file ownership and Docker permissions
4. **Network Issues**: Verify firewall settings and port accessibility

### Debug Commands

```bash
# Check service logs
docker-compose logs -f whatsapp-service

# Check all services status
docker-compose ps

# Monitor resource usage
docker stats

# Validate configuration
docker-compose config
```

### Log Analysis

Access centralized logs through:
- **Application Logs**: `/app/logs/` directory
- **Elasticsearch**: Structured log search
- **Kibana**: Visual log analysis
- **Grafana**: Metrics correlation

## 📝 Maintenance

### Regular Tasks

1. **Weekly**: Review monitoring dashboards and alerts
2. **Monthly**: Update base images and dependencies
3. **Quarterly**: Security audit and penetration testing
4. **Annually**: Disaster recovery testing

### Updates and Patches

```bash
# Update Docker images
npm run docker:update

# Rebuild with latest security patches
npm run docker:rebuild

# Update monitoring stack
./scripts/update-monitoring.sh
```

## 🔗 Useful Commands

```bash
# View all available Docker commands
npm run

# Start with custom configuration
docker-compose --env-file .env.production up -d

# Scale specific services
docker-compose up -d --scale whatsapp-service=3

# View metrics
curl http://localhost:9090/metrics

# Backup database
./scripts/backup.sh --database-only

# Health check all services
./scripts/health-check.sh --verbose
```

## 📞 Support

For issues and questions:
1. Check logs in Kibana dashboard
2. Review Grafana alerts
3. Examine Docker container status
4. Consult application health endpoints

## 🏆 Production Readiness Checklist

- ✅ Multi-stage optimized Docker build
- ✅ Security hardening implemented
- ✅ Monitoring and alerting configured
- ✅ Automated backup system
- ✅ Health monitoring enabled
- ✅ Zero-downtime deployment ready
- ✅ SSL/TLS support configured
- ✅ Rate limiting and DDoS protection
- ✅ Log aggregation and analysis
- ✅ Performance optimization applied
- ✅ Disaster recovery procedures documented
- ✅ Security audit completed

Your WhatsApp Private Messaging Service is now production-ready with enterprise-grade Docker infrastructure! 🎉
