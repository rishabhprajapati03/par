export const dynamic = "force-dynamic";
import "@fontsource-variable/manrope/index.css";
import "./globals.css";
export const metadata = {
  title: "Veylo · Dual-camera calls",
  description: "Share both sides of your camera in a private video call.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
