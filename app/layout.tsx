import type { Metadata } from "next";
import Script from "next/script";
import { Source_Serif_4 } from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/components/ToastProvider";
import { ServiceStatusBanner } from "@/components/ServiceStatusBanner";

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-source-serif",
});

export const metadata: Metadata = {
  title: "Medaf Skin Care | Admin",
  description: "Medaf Skin Care administration portal",
  icons: {
    icon: [{ url: "/medaf_hand_sm.png", type: "image/png" }],
    apple: [{ url: "/medaf_hand_sm.png", type: "image/png" }],
    shortcut: ["/medaf_hand_sm.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${sourceSerif.variable} h-full`} suppressHydrationWarning>
      <head>
        {/* Required for Telegram Mini Apps — must be in root layout for beforeInteractive */}
        <Script
          src="https://telegram.org/js/telegram-web-app.js"
          strategy="beforeInteractive"
        />
      </head>
      <body className="min-h-full flex flex-col antialiased">
        <ToastProvider>
          {children}
          <ServiceStatusBanner />
        </ToastProvider>
      </body>
    </html>
  );
}
