#!/bin/sh
set -e

# Lightweight entrypoint to ensure mounted directories are writable and drop privileges
# when running as root. Designed to be run under dumb-init as PID 1.

# Default writable paths expected by the app
WRITABLE_PATHS="/app/.wwebjs_auth /app/.wwebjs_cache /app/logs /app/tmp /app/uploads"

if [ "$(id -u)" = '0' ]; then
  echo "Entrypoint running as root. Fixing permissions..."
  # Attempt to chown mounted paths to whatsapp user (uid 1001). Ignore failures.
  for p in $WRITABLE_PATHS; do
    if [ -e "$p" ] || mkdir -p "$p" 2>/dev/null; then
      # Use find to chown only files not already owned by the target user
      # This is safer for mounted volumes where host user might be root.
      find "$p" ! -user 1001 -exec chown 1001:1001 '{}' + 2>/dev/null || true
    fi
  done
  echo "Permissions fixed."

  # If su-exec is available, use it to drop privileges to the whatsapp user.
  if command -v su-exec >/dev/null 2>&1; then
    exec su-exec whatsapp "$@"
  fi

  # Fallback: try to run as whatsapp by switching user with su if available
  if command -v su >/dev/null 2>&1; then
    # Use "$*" to pass all arguments as a single string to the new shell
    exec su -s /bin/sh -c "exec \"$*\"" whatsapp
  fi

  # As a last resort, just exec the command (may run as root)
  exec "$@"
else
  # Already running as non-root, just execute the command
  exec "$@"
fi
