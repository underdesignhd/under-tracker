import { Link } from "wouter";
import { Layout } from "@/components/layout";
import { Card } from "@/components/shared";
import { Activity, BookOpen, ChevronRight } from "lucide-react";
import { motion } from "framer-motion";
import { TradingViewMiniChart } from "@/components/tradingview-mini-chart";

const MARKETS = [
  { name: "S&P 500",   symbol: "CMCMARKETS:SPX500M2026" },
  { name: "Nasdaq",    symbol: "ACTIVTRADES:USATECM2026" },
  { name: "Dow Jones", symbol: "CMCMARKETS:US30M2026" },
  { name: "Oro",       symbol: "CMCMARKETS:GOLDJ2026" },
  { name: "Petróleo",  symbol: "CAPITALCOM:CLK2026" },
  { name: "Bitcoin",   symbol: "BITSTAMP:BTCUSD" },
];

export default function Home() {
  return (
    <Layout>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
        <header className="mb-10">
          <h1 className="text-4xl md:text-5xl font-display font-bold text-white mb-4">
            Visión General del Mercado
          </h1>
          <p className="text-muted-foreground text-lg">Tu centro de análisis de mercado y ejecución de estrategias de trading.</p>
        </header>

        {/* Market Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-16">
          {MARKETS.map((market, i) => (
            <motion.div
              key={market.symbol}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: i * 0.08 }}
            >
              <Card className="overflow-hidden relative group hover:border-white/10 p-0">
                <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none z-10" />
                <p className="text-sm font-medium text-muted-foreground px-5 pt-4">{market.name}</p>
                <TradingViewMiniChart symbol={market.symbol} />
              </Card>
            </motion.div>
          ))}
        </div>

        <h2 className="text-3xl font-display font-bold text-white mb-8 flex items-center gap-3">
          Herramientas <div className="h-[2px] flex-1 bg-gradient-to-r from-border to-transparent ml-4" />
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <Link href="/backtesting" className="group block">
            <Card className="p-8 h-full bg-gradient-to-br from-card to-card/50 hover:border-primary/50 transition-all duration-500 hover:shadow-2xl hover:shadow-primary/10">
              <div className="h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-500">
                <Activity className="h-8 w-8 text-primary" />
              </div>
              <h3 className="text-3xl font-display font-bold text-white mb-4 group-hover:text-primary transition-colors">Backtesting</h3>
              <p className="text-muted-foreground text-lg mb-8">
                Diseña, prueba y analiza tus estrategias de trading. Gestiona métricas de rendimiento e itera sobre tus setups.
              </p>
              <div className="flex items-center text-primary font-medium">
                Abrir panel <ChevronRight className="ml-2 h-5 w-5 group-hover:translate-x-2 transition-transform" />
              </div>
            </Card>
          </Link>

          <Link href="/journal" className="group block">
            <Card className="p-8 h-full bg-gradient-to-br from-card to-card/50 hover:border-primary/50 transition-all duration-500 hover:shadow-2xl hover:shadow-primary/10">
              <div className="h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-500">
                <BookOpen className="h-8 w-8 text-primary" />
              </div>
              <h3 className="text-3xl font-display font-bold text-white mb-4 group-hover:text-primary transition-colors">Journal</h3>
              <p className="text-muted-foreground text-lg mb-8">
                Registra y revisa cada operación en detalle. Sube capturas, filtra por resultado y lleva un seguimiento completo de tu trading.
              </p>
              <div className="flex items-center text-primary font-medium">
                Abrir panel <ChevronRight className="ml-2 h-5 w-5 group-hover:translate-x-2 transition-transform" />
              </div>
            </Card>
          </Link>
        </div>
      </motion.div>
    </Layout>
  );
}
