export const dynamic = "force-dynamic";
import "@fontsource-variable/manrope/index.css";
import "./globals.css";
import { Wake } from "@/components/Wake";
import { signalingOrigin } from "@/lib/signaling-config";
export const metadata = {
  title: "Veylo · Dual-camera calls",
  description: "Share both sides of your camera in a private video call.",
};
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
