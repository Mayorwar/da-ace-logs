import React from "react";
import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { getCurrentUser } from "@/modules/auth";
import { RealtorShell } from "@/components/layout/RealtorShell";

export const dynamic = "force-dynamic";

export default async function RealtorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  if (user.role === UserRole.SUPER_ADMIN) {
    redirect("/admin");
  }

  return <RealtorShell userName={user.name}>{children}</RealtorShell>;
}
