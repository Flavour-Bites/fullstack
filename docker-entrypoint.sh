#!/bin/sh
set -e

echo "[entrypoint] Applying database migrations..."
if ! MIGRATE_OUTPUT=$(npx prisma migrate deploy 2>&1); then
  echo "$MIGRATE_OUTPUT"
  cat >&2 <<'EOF'
[entrypoint] Database migrations failed. The server will not start.

If this database was created with `prisma db push`, verify that its schema
matches the current Prisma schema and record the baseline explicitly:

  npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code
  npm run db:baseline -- --confirm

If the diff is not empty, reconcile the drift before baselining. Never reset a
database that contains real customer data.
EOF
  exit 1
fi

printf '%s\n' "$MIGRATE_OUTPUT"
echo "[entrypoint] Starting server..."
exec node dist/server.cjs
