import * as React from "react";
import { Link, useLocation } from "wouter";
import { Activity, BookOpen, DatabaseZap, LayoutDashboard, LogOut, TrendingUp, Archive } from "lucide-react";
import { cn } from "@/lib/utils";
import { MarketSessions } from "./market-sessions";
import { useAuth } from "@/lib/auth";

function BackupReminderCard() {
  const todayKey = `backup-reminder-dismissed-${new Date().toISOString().slice(0, 10)}`;
  const isSunday = new Date().getDay() === 0;
  const [dismissed, setDismissed] = React.useState(() => {
    return localStorage.getItem(todayKey) === "true";
  });

  if (!isSunday || dismissed) return null;

  function dismiss() {
    localStorage.setItem(todayKey, "true");
    setDismissed(true);
  }

  return (
    <div className="mx-4 mb-3 rounded-xl bg-red-600/90 border border-red-400/30 p-3 relative">
      <button
        onClick={dismiss}
        className="absolute top-1.5 right-2.5 text-[10px] text-red-100/70 hover:text-white transition-colors"
      >
        cerrar
      </button>
      <div className="flex items-start gap-2 pr-8">
        <Archive className="h-4 w-4 text-red-100 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-xs font-semibold text-white leading-snug">Backup automático</p>
          <p className="text-[10px] text-red-100/80 mt-0.5 leading-snug">
            El backup de esta semana se ha guardado en la carpeta <span className="font-mono">backups/</span>
          </p>
        </div>
      </div>
    </div>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { logout } = useAuth();

  const navItems = [
    { href: "/", label: "Dashboard", icon: LayoutDashboard },
    { href: "/backtesting", label: "Backtesting", icon: Activity },
    { href: "/journal", label: "Journal", icon: BookOpen },
    { href: "/backup", label: "Backup", icon: DatabaseZap },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col md:flex-row relative">
      {/* Sidebar */}
      <aside className="w-full md:w-72 border-r border-white/5 bg-card/30 backdrop-blur-xl flex-shrink-0 relative z-10 md:h-screen md:sticky md:top-0 flex flex-col overflow-y-auto">
        <div className="p-8 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-primary to-blue-600 flex items-center justify-center shadow-lg shadow-primary/20">
            <TrendingUp className="text-white h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display font-bold text-xl tracking-tight text-white">Under Tracker</h1>
            <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Professional</p>
          </div>
        </div>

        <nav className="flex-1 px-4 space-y-2">
          {navItems.map((item) => {
            const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href));
            return (
              <Link key={item.href} href={item.href} className={cn(
                "flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-300 font-medium group",
                isActive 
                  ? "bg-primary/10 text-primary border border-primary/20 shadow-inner" 
                  : "text-muted-foreground hover:text-foreground hover:bg-white/5"
              )}>
                <item.icon className={cn("h-5 w-5 transition-transform duration-300", isActive ? "scale-110" : "group-hover:scale-110")} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto">
          <BackupReminderCard />
          <MarketSessions />
          <div className="px-4 pb-2">
            <div className="p-4 rounded-2xl bg-gradient-to-b from-white/5 to-transparent border border-white/5">
              <div className="flex items-center gap-3 mb-2">
                <div className="h-2 w-2 rounded-full bg-success animate-pulse" />
                <span className="text-sm font-medium text-muted-foreground">Estado del sistema</span>
              </div>
              <p className="text-xs text-muted-foreground">Todos los sistemas operativos. Conectado al servidor local.</p>
            </div>
          </div>
          <div className="px-4 pb-4">
            <button
              onClick={() => logout()}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-2xl border border-white/5 bg-white/[0.03] hover:bg-red-500/10 hover:border-red-500/20 text-white/40 hover:text-red-400 transition-all duration-200 text-sm font-medium"
            >
              <LogOut className="h-4 w-4" />
              Cerrar sesión
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-x-hidden relative">
        <div className="absolute top-0 left-0 w-full h-96 bg-gradient-to-b from-primary/5 to-transparent pointer-events-none" />
        <div className="p-6 md:p-10 max-w-7xl mx-auto relative z-10">
          {children}
        </div>
      </main>
    </div>
  );
}
