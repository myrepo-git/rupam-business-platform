
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://rupambarman.com"),
  title: {
    default: "Rupam Barman — Technology Entrepreneur & Software Builder",
    template: "%s | Rupam Barman",
  },
  description:
    "Rupam Barman builds practical software products and digital solutions for businesses.",
  applicationName: "Rupam Barman",
  openGraph: {
    title: "Rupam Barman — Technology Entrepreneur & Software Builder",
    description:
      "Building useful software products and practical technology for businesses.",
    type: "website",
    url: "https://rupambarman.com",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">{children}</body>
    </html>
  );
}
