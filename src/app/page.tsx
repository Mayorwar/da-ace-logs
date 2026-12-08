import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { getCurrentUser } from "@/modules/auth";
import { SignupForm } from "@/components/auth/SignupForm";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) {
    redirect(user.role === UserRole.SUPER_ADMIN ? "/admin" : "/realtor");
  }

  return <SignupForm />;
}
