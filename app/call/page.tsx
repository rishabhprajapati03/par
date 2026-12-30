import { signalingOrigin, stunUrls } from "@/lib/config";
import Room from "@/components/Room";

export default function CallPage() {
  return <Room signalOrigin={signalingOrigin()} stun={stunUrls()} />;
}
