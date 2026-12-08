import type { Metadata, Viewport } from "next";
import { AmbientBackground, ToastProvider } from "@/components/ui";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Da Ace Cribs Logs",
    template: "%s | Da Ace Cribs Logs",
  },
  description:
    "Internal daily activity logging and management portal for Da Ace Cribs.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Da Ace Logs",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ecf7f2" },
    { media: "(prefers-color-scheme: dark)", color: "#041511" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased selection:bg-emerald-500/30">
        <AmbientBackground />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
