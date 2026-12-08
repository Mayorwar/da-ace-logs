import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const now = new Date();
  const [sessions, verifications, resets, idempotencyKeys, reportJobs] =
    await Promise.all([
      prisma.session.deleteMany({ where: { expires: { lt: now } } }),
      prisma.emailVerificationToken.deleteMany({
        where: { expiresAt: { lt: now } },
      }),
      prisma.passwordResetToken.deleteMany({
        where: { expiresAt: { lt: now } },
      }),
      prisma.idempotencyKey.deleteMany({
        where: { expiresAt: { lt: now } },
      }),
      prisma.reportJob.deleteMany({
        where: { expiresAt: { lt: now } },
      }),
    ]);

  console.log(
    JSON.stringify({
      timestamp: now.toISOString(),
      level: "info",
      event: "maintenance.cleanup_completed",
      deleted: {
        sessions: sessions.count,
        emailVerificationTokens: verifications.count,
        passwordResetTokens: resets.count,
        idempotencyKeys: idempotencyKeys.count,
        reportJobs: reportJobs.count,
      },
    })
  );
}

main()
  .catch((err) => {
    console.error(
      JSON.stringify({
        level: "error",
        event: "maintenance.cleanup_failed",
        error: err instanceof Error ? err.message : String(err),
      })
    );
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
