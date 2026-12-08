import { NextResponse } from "next/server";

const CHUNK_SIZE = 32 * 1024;

export function createStreamedPdfResponse(
  pdfBytes: Uint8Array,
  filename: string,
  requestId: string
): NextResponse {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let offset = 0; offset < pdfBytes.byteLength; offset += CHUNK_SIZE) {
        controller.enqueue(
          pdfBytes.subarray(offset, Math.min(offset + CHUNK_SIZE, pdfBytes.byteLength))
        );
      }
      controller.close();
    },
  });

  const safeFilename = filename.replace(/[^a-zA-Z0-9._-]/g, "_");

  return new NextResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${safeFilename}"`,
      "Content-Length": String(pdfBytes.byteLength),
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
      "x-request-id": requestId,
    },
  });
}
