import { randomBytes } from "node:crypto";
import { stunUrls } from "./config";
import { maxPeople } from "./protocol";
import type { ClientMessage, Credentials, ServerMessage } from "./protocol";
import { relay } from "./relay";
const key = () => randomBytes(24).toString("hex");
export interface Channel {
  send: (msg: ServerMessage) => void;
  close: () => void;
}
type Member = {
  request: string;
  approved: boolean;
  name: string;
  session: string;
  channel?: Channel;
  until: number;
};
type Room = {
  hostToken: string;
  guests: Map<string, Member>;
  pairs: Map<number, [Member, Member]>;
  expires: number;
  deadline: number;
  host?: Member;
  locked?: boolean;
  epoch: number;
  // Access to the relay, for approved people only.
  relay?: Awaited<ReturnType<typeof relay>>;
  asking?: boolean;
};
export class Rooms {
  rooms = new Map<string, Room>();
  members = new Map<Channel, { id: string; member: Member }>();

  constructor(
    private ttl = 3600000,
    // Phones pause pages in the background, so allow time to come back. The
    // room depends on the host, who gets longer.
    private grace = 120000,
    private hostGrace = 600000,
    private askRelay = relay,
  ) {}

  // Runs when someone arrives, so the answer is there before anyone is let in.
  // After a failure, the next arrival tries again.
  private async prepare(r: Room) {
    if (r.relay || r.asking) return;
    r.asking = true;
    r.relay = await this.askRelay();
    r.asking = false;
  }

  private ice(r: Room) {
    const stun = stunUrls();
    return [...(stun ? [{ urls: stun.split(",") }] : []), ...(r.relay ?? [])];
  }

  create(): Credentials | null {
    if (this.rooms.size >= 2000) return null;
    const host = key();
    let room: string;
    do {
      room = Array.from(
        randomBytes(6),
        (n) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[n % 32],
      ).join("");
    } while (this.rooms.has(room));
    this.rooms.set(room, {
      hostToken: host,
      expires: Date.now() + this.ttl,
      deadline: Date.now() + 30000,
      guests: new Map(),
      pairs: new Map(),
      epoch: 0,
    });
    return { room, host };
  }

  private drop(
    member: Member | undefined,
    type: "declined" | "ended" | "removed",
  ) {
    const ch = member?.channel;
    if (!ch) return;
    this.members.delete(ch);
    ch.send({ type });
    ch.close();
  }

  private finish(id: string, r: Room) {
    this.rooms.delete(id);
    this.drop(r.host, "ended");
    for (const g of r.guests.values()) this.drop(g, "ended");
  }

  private pending(r: Room) {
    const g = [...r.guests.values()].find((g) => !g.approved && g.channel);
    r.host?.channel?.send({
      type: "waiting",
      request: g?.request,
      name: g?.name,
    });
  }

  private unlink(r: Room, m: Member) {
    for (const [epoch, pair] of r.pairs) {
      if (!pair.includes(m)) continue;
      r.pairs.delete(epoch);
      const other = pair[0] === m ? pair[1] : pair[0];
      other.channel?.send({ type: "departed", epoch });
    }
  }

  private removeGuest(
    r: Room,
    g: Member,
    type: "declined" | "ended" | "removed" = g.approved ? "ended" : "declined",
  ) {
    this.drop(g, type);
    r.guests.delete(g.session);
    this.unlink(r, g);
    this.pending(r);
  }

  // Each epoch identifies one pair. Only the two endpoints can relay on it.
  private connect(r: Room, m: Member) {
    this.unlink(r, m);
    if (!m.channel) return;
    const remaining = Math.max(0, Math.ceil((r.expires - Date.now()) / 1000));
    let paired = false;
    for (const other of [r.host, ...r.guests.values()]) {
      if (!other?.approved || !other.channel || other === m) continue;
      paired = true;
      const epoch = ++r.epoch;
      r.pairs.set(epoch, [other, m]);
      other.channel.send({
        type: "start",
        epoch,
        polite: false,
        name: m.name,
        iceServers: this.ice(r),
        remaining,
      });
      m.channel.send({
        type: "start",
        epoch,
        polite: true,
        name: other.name,
        iceServers: this.ice(r),
        remaining,
      });
    }
    if (!paired && m !== r.host) m.channel.send({ type: "offline" });
  }

  private expired(id: string, r: Room, now: number) {
    if (now >= r.expires || now >= (r.host?.until ?? r.deadline)) {
      this.finish(id, r);
      return true;
    }
    for (const g of r.guests.values())
      if (now >= g.until) this.removeGuest(r, g);
    return !this.rooms.has(id);
  }

  sweep(now = Date.now()) {
    for (const [id, r] of this.rooms) this.expired(id, r, now);
  }

  disconnect(ch: Channel) {
    const m = this.members.get(ch);
    if (!m) return;
    this.members.delete(ch);
    m.member.channel = undefined;
    const r = this.rooms.get(m.id);
    m.member.until =
      Date.now() + (r?.host === m.member ? this.hostGrace : this.grace);
    if (!r) return;
    if (!m.member.approved) this.pending(r);
    else
      for (const [epoch, pair] of r.pairs)
        if (pair.includes(m.member))
          pair
            .find((p) => p !== m.member)
            ?.channel?.send({ type: "offline", epoch });
  }

  leave(id: string, token: string, session: string) {
    const r = this.rooms.get(id);
    if (!r) return;
    if (token === r.hostToken && session === r.host?.session)
      this.finish(id, r);
    const g = r.guests.get(session);
    if (token === "guest" && g) this.removeGuest(r, g);
  }

  handle(ch: Channel, msg: ClientMessage) {
    const deny = () => {
      ch.send({ type: "unavailable" });
      ch.close();
    };
    const current = this.members.get(ch);
    if (msg.type === "auth" && !current) {
      const r = this.rooms.get(msg.room);
      if (!r || this.expired(msg.room, r, Date.now())) return deny();
      const host = msg.token === r.hostToken;
      if (!host && (msg.token !== "guest" || !r.host)) return deny();
      const old = host ? r.host : r.guests.get(msg.session);
      if (old && old.session !== msg.session) return deny();
      // Someone who was already let in, or is waiting, may still return.
      const refused =
        !host &&
        !old &&
        (r.locked
          ? "locked"
          : r.guests.size >= maxPeople - 1
            ? "full"
            : undefined);
      if (refused) {
        ch.send({ type: refused });
        ch.close();
        return;
      }
      if (old?.channel) {
        this.members.delete(old.channel);
        old.channel.close();
      }
      const member: Member = old ?? {
        session: msg.session,
        name: msg.name,
        request: key(),
        approved: host,
        until: Infinity,
      };
      member.channel = ch;
      member.until = Infinity;
      if (host) r.host = member;
      else r.guests.set(msg.session, member);
      this.members.set(ch, { id: msg.room, member });
      void this.prepare(r);
      if (member.approved) this.connect(r, member);
      else ch.send({ type: "waiting" });
      if (host || !member.approved) this.pending(r);
      if (host && r.locked) ch.send({ type: "lock", locked: true });
      return;
    }
    if (!current || msg.type === "auth") return deny();
    if (msg.type === "alive") return;
    const { id, member } = current,
      r = this.rooms.get(id);
    if (!r || this.expired(id, r, Date.now())) return;
    const host = r.host === member;
    if (msg.type === "leave") {
      if (host) this.finish(id, r);
      else this.removeGuest(r, member);
    } else if (msg.type === "remove" || msg.type === "mute") {
      if (!host) return deny();
      const pair = r.pairs.get(msg.epoch);
      const guest = pair?.includes(member) && pair.find((p) => p !== member);
      if (!guest) return;
      if (msg.type === "mute") guest.channel?.send({ type: "mute" });
      else this.removeGuest(r, guest, "removed");
    } else if (msg.type === "lock") {
      if (!host) return deny();
      r.locked = msg.locked;
      ch.send(msg);
    } else if (msg.type === "decision") {
      if (!host) return deny();
      const guest = [...r.guests.values()].find(
        (g) => !g.approved && g.channel,
      );
      if (!guest || guest.request !== msg.request) return;
      if (!msg.allow) return this.removeGuest(r, guest);
      guest.approved = true;
      this.connect(r, guest);
      this.pending(r);
    } else {
      if (!member.approved) return deny();
      const pair = r.pairs.get(msg.epoch);
      if (pair?.includes(member))
        pair.find((p) => p !== member)?.channel?.send(msg);
    }
  }
}
declare global {
  var callRooms: Rooms | undefined;
}
