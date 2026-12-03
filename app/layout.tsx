import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import "./document-layout.css";
import "./quotation-designs.css";
import "./layout-alignment.css";
import PwaProvider from "./pwa-provider";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#0B111E",
};

export const metadata: Metadata = {
  title: "Techomie Flow | Noviq Operations",
  description: "Secure quotations and operations workspace for Techomie Smart Devices.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Techomie Flow",
  },
  icons: {
    icon: [
      { url: "/tab-logo.jpg", type: "image/jpeg" },
    ],
    shortcut: "/tab-logo.jpg",
    apple: [
      { url: "/tab-logo.jpg", type: "image/jpeg" },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="manifest" href="/manifest.json" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Techomie Flow" />
      </head>
      <body className={`${inter.variable} antialiased`}>
        {children}
        <PwaProvider />
      </body>
    </html>
  );
}

