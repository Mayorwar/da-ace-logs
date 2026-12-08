import { UserRole } from "@prisma/client";
import { withDynamicApiHandler } from "@/lib/http";
import { requireRole } from "@/modules/auth";
import { reportsService } from "@/modules/reports";
import { createStreamedPdfResponse } from "@/modules/reports/stream-pdf";

export const GET = withDynamicApiHandler<{ jobId: string }>(
  async (_req, params, ctx) => {
    const { user } = await requireRole(UserRole.SUPER_ADMIN);
    const { pdfBytes, filename } = await reportsService.getJobDownload(
      user,
      params.jobId
    );
    return createStreamedPdfResponse(pdfBytes, filename, ctx.requestId);
  }
);
