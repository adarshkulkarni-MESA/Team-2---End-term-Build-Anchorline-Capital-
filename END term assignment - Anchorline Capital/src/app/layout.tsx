import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Anchorline Capital · News-Driven Pilot",
  description: "An autonomous, auditable, paper-trading pilot: every trade traced to a news event, checked by code, explained in writing. Built by Adarsh Kulkarni.",
};
export const viewport: Viewport = { themeColor: "#060814", width: "device-width", initialScale: 1 };

const themeScript = `try{var t=localStorage.getItem('al-theme');if(t)document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>{children}</body>
    </html>
  );
}
