import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { makeId } from '../../src/shared/utils/ids.js';
import { CATEGORY_SEEDS } from './categories.js';
import { SAMPLE_REQUESTS } from './requests.js';
import { GALLERY_ITEMS } from './gallery.js';
import { SAMPLE_REVIEWS } from './reviews.js';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding baseline sample custom cake requests, gallery items, and reviews into Neon database...');

  if (!process.env.DATABASE_URL) {
    console.error('ERROR: DATABASE_URL environment variable is missing.');
    process.exit(1);
  }

  // Seed Admin User (env-driven)
  const adminTelegramId = process.env.ADMIN_TELEGRAM_ID?.trim();
  if (!adminTelegramId) {
    if (process.env.NODE_ENV === 'production') {
      console.error('ERROR: ADMIN_TELEGRAM_ID environment variable is required to seed an admin user in production.');
      process.exit(1);
    }
    console.warn('Skipping admin user seed: ADMIN_TELEGRAM_ID is not set.');
  } else {
    const adminName = process.env.ADMIN_NAME?.trim() || 'Admin';
    const adminUsername = process.env.ADMIN_TELEGRAM_USERNAME?.trim() || null;
    const adminPhone = process.env.ADMIN_TELEGRAM_PHONE?.trim() || null;

    const adminUser = await prisma.user.upsert({
      where: { telegramId: adminTelegramId },
      update: {
        name: adminName,
        telegramUsername: adminUsername,
        telegramPhone: adminPhone,
        role: 'admin',
        notifyViaTelegram: true,
        language: 'en',
      },
      create: {
        id: makeId('usr'),
        name: adminName,
        telegramId: adminTelegramId,
        telegramUsername: adminUsername,
        telegramPhone: adminPhone,
        role: 'admin',
        notifyViaTelegram: true,
        language: 'en',
      },
    });
    console.log(`Upserted admin user: ${adminUser.id} (${adminUser.name})`);
  }

  const categoryMap = new Map(CATEGORY_SEEDS.map((category) => [category.slug, category.id]));

  // A. Seed Categories
  for (const category of CATEGORY_SEEDS) {
    const record = await prisma.category.upsert({
      where: { id: category.id },
      update: category,
      create: category,
    });
    console.log(`Upserted category: ${record.id} (${record.name})`);
  }

  const includeSampleData =
    process.env.NODE_ENV !== 'production' || process.env.SEED_SAMPLE_DATA === 'true';

  if (includeSampleData) {
    // B. Seed Requests
    for (const req of SAMPLE_REQUESTS) {
      const record = await prisma.customCakeRequest.upsert({
        where: { id: req.id },
        update: req as any,
        create: req as any
      });
      console.log(`Upserted custom cake request: ${record.id} (${record.contactName})`);
    }

    // C. Seed Gallery Items
    for (const item of GALLERY_ITEMS) {
      const categoryId = categoryMap.get(item.categorySlug) || CATEGORY_SEEDS[0].id;
      const { categorySlug, ...rest } = item;
      const record = await prisma.product.upsert({
        where: { id: item.id },
        update: { ...rest, categoryId },
        create: { ...rest, categoryId }
      });
      console.log(`Upserted product item: ${record.id} (${record.name})`);
    }

    // D. Seed Reviews (idempotent; leaves user-created reviews untouched)
    for (const review of SAMPLE_REVIEWS) {
      const record = await prisma.review.upsert({
        where: { id: review.id },
        update: review,
        create: review
      });
      console.log(`Upserted review: ${record.id} (${review.author})`);
    }
  } else {
    console.log('Skipping sample requests, gallery items, and reviews in production.');
  }

  // E. Seed Business Availability Policy
  const existingPolicy = await prisma.businessAvailabilityPolicy.findFirst();
  if (!existingPolicy) {
    const policy = await prisma.businessAvailabilityPolicy.create({
      data: {
        isEnabled: true,
        timezone: 'Africa/Addis_Ababa',
        minimumLeadTimeHours: 48,
        mondayEnabled: false,
        tuesdayEnabled: false,
        wednesdayEnabled: false,
        thursdayEnabled: false,
        fridayEnabled: false,
        saturdayEnabled: true,
        sundayEnabled: true,
      },
    });
    console.log(`Created business availability policy: ${policy.id}`);
  } else {
    console.log(`Business availability policy already exists: ${existingPolicy.id}`);
  }

  console.log('Database successfully seeded with requests, gallery items, and reviews!');
}

main()
  .catch((e) => {
    console.error('Seeding failed with error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
