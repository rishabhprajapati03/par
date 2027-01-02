import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope/index.css";
import "./globals.css";
import { InstallOffer } from "@/components/Install";
import { Wake } from "@/components/Wake";
import { background, description } from "@/lib/brand";
import { signalingOrigin } from "@/lib/config";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Gossip · Video calls",
  description,
  applicationName: "Gossip",
  // The name under the icon on an iPhone, and a dark bar above the app.
  appleWebApp: { title: "Gossip", statusBarStyle: "black" },
  openGraph: { title: "Join me on Gossip", description, siteName: "Gossip" },
};
export const viewport: Viewport = { themeColor: background };
export default function Layout({ children }: { children: React.ReactNode }) {
  const signal = signalingOrigin();
  return (
    <html lang="en">
      <body>
        {children}
        <InstallOffer />
        {signal && <Wake origin={signal} />}
      </body>
    </html>
  );
}
