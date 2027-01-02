import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope/index.css";
import "./globals.css";
import { Wake } from "@/components/Wake";
import { signalingOrigin } from "@/lib/config";
export const dynamic = "force-dynamic";
const description =
  "Start a video call and share the link. No app or account needed.";
export const metadata: Metadata = {
  title: "Gossip · Video calls",
  description,
  applicationName: "Gossip",
  openGraph: { title: "Join me on Gossip", description, siteName: "Gossip" },
};
export const viewport: Viewport = { themeColor: "#0b141a" };
export default function Layout({ children }: { children: React.ReactNode }) {
  const signal = signalingOrigin();
  return (
    <html lang="en">
      <body>
        {children}
        {signal && <Wake origin={signal} />}
      </body>
    </html>
  );
}
