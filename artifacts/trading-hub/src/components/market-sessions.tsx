import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface Session {
  label: string;
  countryCode: string;
  timezone: string;
  openH: number;
  openM: number;
  closeH: number;
  closeM: number;
}

const SESSIONS: Session[] = [
  { label: "Nueva York", countryCode: "us", timezone: "America/New_York", openH: 9,  openM: 30, closeH: 16, closeM: 0  },
  { label: "Londres",    countryCode: "gb", timezone: "Europe/London",    openH: 8,  openM: 0,  closeH: 16, closeM: 30 },
  { label: "Tokio",      countryCode: "jp", timezone: "Asia/Tokyo",       openH: 9,  openM: 0,  closeH: 15, closeM: 30 },
];

function getPartsInTz(tz: string, now: Date) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: false,
    weekday: "short",
    year: "numeric", month: "2-digit", day: "2-digit",
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  return {
    hour: parseInt(parts.hour),
    minute: parseInt(parts.minute),
    second: parseInt(parts.second),
    weekday: parts.weekday, // Mon, Tue, …
  };
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function formatCountdown(totalSecs: number) {
  const h = Math.floor(totalSecs / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  const s = totalSecs % 60;
  if (h > 0) return `${pad(h)}h ${pad(m)}m ${pad(s)}s`;
  return `${pad(m)}m ${pad(s)}s`;
}

function getSessionState(session: Session, now: Date) {
  const { hour, minute, second, weekday } = getPartsInTz(session.timezone, now);

  const localTime = `${pad(hour)}:${pad(minute)}:${pad(second)}`;
  const isWeekend = weekday === "Sat" || weekday === "Sun";

  if (isWeekend) {
    // Count seconds until Monday 00:00 in that tz, then add openH:openM
    const dayOffset = weekday === "Sat" ? 2 : 1;
    const secsToMidnight =
      (24 - hour) * 3600 - minute * 60 - second;
    const secsToOpen =
      secsToMidnight + (dayOffset - 1) * 86400 + session.openH * 3600 + session.openM * 60;
    return { localTime, isOpen: false, countdown: formatCountdown(secsToOpen), label: "Abre el lunes" };
  }

  const nowSecs = hour * 3600 + minute * 60 + second;
  const openSecs = session.openH * 3600 + session.openM * 60;
  const closeSecs = session.closeH * 3600 + session.closeM * 60;

  if (nowSecs >= openSecs && nowSecs < closeSecs) {
    const remaining = closeSecs - nowSecs;
    return { localTime, isOpen: true, countdown: formatCountdown(remaining), label: "Cierra en" };
  }

  if (nowSecs < openSecs) {
    const remaining = openSecs - nowSecs;
    return { localTime, isOpen: false, countdown: formatCountdown(remaining), label: "Abre en" };
  }

  // Market already closed today — count until tomorrow open (or Monday if Friday)
  const secsToTomorrow = 86400 - nowSecs + openSecs;
  const isFriday = weekday === "Fri";
  const secsToOpen = isFriday ? secsToTomorrow + 2 * 86400 : secsToTomorrow;
  const openLabel = isFriday ? "Abre el lunes" : "Abre en";
  return { localTime, isOpen: false, countdown: formatCountdown(secsToOpen), label: openLabel };
}

function SessionCard({ session }: { session: Session }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const { localTime, isOpen, countdown, label } = getSessionState(session, now);

  return (
    <div className="rounded-xl bg-white/[0.03] border border-white/5 flex items-stretch overflow-hidden">
      {/* Flag circle — flush left, covers full card height */}
      <div className="flex-shrink-0 flex items-center justify-center bg-white/[0.03] border-r border-white/5 px-2.5">
        <div className="h-11 w-11 rounded-full overflow-hidden border border-white/15 shadow-md flex-shrink-0">
          <img
            src={`https://flagcdn.com/w80/${session.countryCode}.png`}
            alt={session.label}
            className="h-full w-full object-cover"
          />
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 px-3 py-2">
        {/* Row 1: name + time */}
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-xs font-semibold text-white/80">{session.label}</span>
          <span className="font-mono text-xs text-white/60">{localTime}</span>
        </div>

        {/* Row 2+3: status (vertically centered) + label/countdown stacked */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <span className={cn(
              "h-1.5 w-1.5 rounded-full flex-shrink-0",
              isOpen ? "bg-green-400 animate-pulse" : "bg-red-400/60"
            )} />
            <span className={cn(
              "text-[10px] font-medium uppercase tracking-wide",
              isOpen ? "text-green-400" : "text-red-400/70"
            )}>
              {isOpen ? "Abierta" : "Cerrada"}
            </span>
          </div>

          <div className="flex-1 text-right">
            <div className="text-[9px] text-white/40 leading-tight">{label}</div>
            <div className="font-mono text-[10px] font-semibold text-white/70 leading-tight">{countdown}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MarketSessions() {
  return (
    <div className="px-4 mb-3 space-y-2">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-white/30 px-1 mb-2">
        Sesiones de mercado
      </p>
      {SESSIONS.map((s) => (
        <SessionCard key={s.timezone} session={s} />
      ))}
    </div>
  );
}
