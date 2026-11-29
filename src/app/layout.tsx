import type { Metadata, Viewport } from "next";
import { Roboto } from "next/font/google";
import "./globals.css";
import { StoreProvider } from "@/lib/store";
import { TopNav } from "@/components/Nav";
import { AiProvider } from "@/lib/ai";

const roboto = Roboto({ variable: "--font-roboto", subsets: ["latin"], weight: ["400", "500", "700"] });

export const metadata: Metadata = {
  title: "SamePage",
  description: "Weekly team surveys, discussion trainings and team goals",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${roboto.variable} antialiased`}>
        <a href="#content" className="skip-link">
          Skip to main content
        </a>
        <StoreProvider>
          <AiProvider>
            <TopNav />
            <main id="content" tabIndex={-1} className="pb-28 outline-none md:pb-12">
              {children}
            </main>
          </AiProvider>
        </StoreProvider>
      </body>
    </html>
  );
}
