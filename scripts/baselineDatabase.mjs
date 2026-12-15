import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';

const migrationsDirectory = join(process.cwd(), 'prisma', 'migrations');
const migrationNames = readdirSync(migrationsDirectory, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && /^\d{14}_/.test(entry.name))
  .map((entry) => entry.name)
  .sort();
const baselineMigration = migrationNames[0];
const prismaCommand = process.platform === 'win32' ? 'npx.cmd' : 'npx';

async function getAppliedMigrationNames(prisma) {
  const [historyTable] = await prisma.$queryRaw`
    SELECT to_regclass('public."_prisma_migrations"') IS NOT NULL AS "exists"
  `;

  if (!historyTable?.exists) {
    return new Set();
  }

  const applied = await prisma.$queryRaw`
    SELECT migration_name
    FROM "_prisma_migrations"
    WHERE finished_at IS NOT NULL
  `;

  return new Set(applied.map((migration) => migration.migration_name));
}

function fail(message) {
  console.error(`[db:baseline] ${message}`);
  process.exit(1);
}

function runPrisma(args) {
  const result = spawnSync(prismaCommand, ['prisma', ...args], {
    stdio: 'inherit',
    env: process.env,
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

async function main() {
  if (!process.argv.includes('--confirm')) {
    fail('Refusing to modify migration history without --confirm.');
  }

  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    fail('DATABASE_URL is required.');
  }

  if (!baselineMigration) {
    fail('No baseline migration was found in prisma/migrations.');
  }

  const prisma = new PrismaClient();

  try {
    const [schemaState] = await prisma.$queryRaw`
      SELECT COUNT(*)::int AS "tableCount"
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `;

    if (schemaState?.tableCount === 0) {
      console.log('[db:baseline] Database is empty. Applying migrations normally.');
      runPrisma(['migrate', 'deploy']);
      return;
    }

    const appliedMigrations = await getAppliedMigrationNames(prisma);

    if (appliedMigrations.has(baselineMigration)) {
      console.log('[db:baseline] Baseline is already recorded. Applying pending migrations.');
      runPrisma(['migrate', 'deploy']);
      return;
    }

    console.log('[db:baseline] Verifying the existing schema matches prisma/schema.prisma...');
    const diff = spawnSync(
      prismaCommand,
      [
        'prisma',
        'migrate',
        'diff',
        '--from-url',
        databaseUrl,
        '--to-schema-datamodel',
        'prisma/schema.prisma',
        '--exit-code',
      ],
      { encoding: 'utf8', env: process.env },
    );

    if (diff.stdout) process.stdout.write(diff.stdout);
    if (diff.stderr) process.stderr.write(diff.stderr);

    if (diff.status !== 0) {
      fail(
        'Existing schema does not match prisma/schema.prisma. Reconcile the drift manually; nothing was changed.',
      );
    }

    const unrecordedMigrations = migrationNames.filter(
      (migration) => !appliedMigrations.has(migration),
    );

    console.log(
      `[db:baseline] Schema matches. Recording ${unrecordedMigrations.length} migration(s) as applied...`,
    );
    for (const migration of unrecordedMigrations) {
      console.log(`[db:baseline] Recording ${migration} as applied...`);
      runPrisma(['migrate', 'resolve', '--applied', migration]);
    }
    runPrisma(['migrate', 'deploy']);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('[db:baseline] Baseline failed.', error);
  process.exit(1);
});
