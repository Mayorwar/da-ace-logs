import { UserRole } from "@prisma/client";
import { withApiHandler, parseQueryParams } from "@/lib/http";
import { requireRole } from "@/modules/auth";
import { reportRequestSchema, reportsService } from "@/modules/reports";
import { createStreamedPdfResponse } from "@/modules/reports/stream-pdf";

export const GET = withApiHandler(async (req, ctx) => {
  const { user } = await requireRole(UserRole.SUPER_ADMIN);
  const input = parseQueryParams(req, reportRequestSchema);

  const { pdfBytes, filename } = await reportsService.generatePdf(user, input);
  return createStreamedPdfResponse(pdfBytes, filename, ctx.requestId);
});
