import { VerifyEmailView } from "@/components/auth/VerifyEmailView";

export const dynamic = "force-dynamic";

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  return <VerifyEmailView token={params.token ?? ""} />;
}
