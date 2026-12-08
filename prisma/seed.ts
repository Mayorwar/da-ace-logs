import { PrismaClient, UserRole, UserStatus } from "@prisma/client";
import argon2 from "argon2";

const prisma = new PrismaClient();

async function main() {
  const email = (process.env.SUPER_ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD ?? "";
  const name = (process.env.SUPER_ADMIN_NAME ?? "Da Ace Super Admin").trim();
  const phone = (process.env.SUPER_ADMIN_PHONE ?? "").trim();

  if (!email || !password || !phone) {
    throw new Error(
      "SUPER_ADMIN_EMAIL, SUPER_ADMIN_PHONE, and SUPER_ADMIN_PASSWORD must be set in environment variables to run seed."
    );
  }

  if (password.length < 10) {
    throw new Error("SUPER_ADMIN_PASSWORD must be at least 10 characters long.");
  }

  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });

  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: {
        name,
        phone,
        role: UserRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: existing.emailVerifiedAt ?? new Date(),
      },
    });
    console.log(
      JSON.stringify({
        level: "info",
        event: "seed.super_admin.verified",
        email,
        message: "Existing SUPER_ADMIN verified (password unchanged).",
      })
    );
    return;
  }

  const admin = await prisma.user.create({
    data: {
      name,
      email,
      phone,
      passwordHash,
      role: UserRole.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
    },
  });

  await prisma.auditEvent.create({
    data: {
      actorId: admin.id,
      action: "SYSTEM_SEED_SUPER_ADMIN",
      entityType: "User",
      entityId: admin.id,
      metadata: { email: admin.email },
    },
  });

  console.log(
    JSON.stringify({
      level: "info",
      event: "seed.super_admin.created",
      userId: admin.id,
      email: admin.email,
    })
  );
}

main()
  .catch((err) => {
    console.error(
      JSON.stringify({
        level: "error",
        event: "seed.failed",
        error: err instanceof Error ? err.message : String(err),
      })
    );
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
