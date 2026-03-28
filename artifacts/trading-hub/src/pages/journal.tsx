import { useState, useCallback, useMemo, useEffect } from "react";
import { Link, useParams, useLocation } from "wouter";
import { Layout } from "@/components/layout";
import { Button, Card, Badge } from "@/components/shared";
import { 
  useGetStrategy, 
  useListTrades, 
  useUploadTrades, 
  useReloadTrades, 
  useUpdateTrade, 
  useDeleteTrade,
  getListTradesQueryKey,
  getGetStrategyQueryKey,
  TradeResult
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useDropzone } from "react-dropzone";
import { ArrowLeft, UploadCloud, RefreshCw, Trash2, FilterX, Image as ImageIcon, CheckCircle2, XCircle, BarChart2, ArrowUp, ArrowDown, Pencil, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export default function TradingJournal() {
  const params = useParams();
  const strategyId = Number(params.id);
  const [location] = useLocation();
  const backPath = location.startsWith("/journal") ? "/journal" : "/backtesting";
  const backLabel = location.startsWith("/journal") ? "Volver a Journal" : "Volver a Backtesting";
  const queryClient = useQueryClient();

  const { data: strategy, isLoading: strategyLoading } = useGetStrategy(strategyId);
  const { data: trades, isLoading: tradesLoading } = useListTrades(strategyId);
  
  const uploadMutation = useUploadTrades();
  const reloadMutation = useReloadTrades();
  const updateMutation = useUpdateTrade();
  const deleteMutation = useDeleteTrade();

  const [expandedTradeId, setExpandedTradeId] = useState<number | null>(null);
  const [editModeTradeId, setEditModeTradeId] = useState<number | null>(null);
  const [editingResult, setEditingResult] = useState<Record<number, TradeResult>>({});
  const [editingNotes, setEditingNotes] = useState<Record<number, string>>({});
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  
  // Filters
  const [yearFilter, setYearFilter] = useState<string>("");
  const [monthFilter, setMonthFilter] = useState<string>("");
  const [resultFilter, setResultFilter] = useState<string>("");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");

  const onDrop = useCallback((acceptedFiles: File[]) => {
    if (acceptedFiles.length === 0) return;
    
    uploadMutation.mutate({
      id: strategyId,
      data: { files: acceptedFiles }
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListTradesQueryKey(strategyId) });
        queryClient.invalidateQueries({ queryKey: getGetStrategyQueryKey(strategyId) });
      }
    });
  }, [strategyId, uploadMutation, queryClient]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ 
    onDrop,
    accept: { 'image/png': ['.png'], 'image/jpeg': ['.jpg', '.jpeg'] }
  });

  const handleReload = () => {
    reloadMutation.mutate({ id: strategyId }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListTradesQueryKey(strategyId) });
        queryClient.invalidateQueries({ queryKey: getGetStrategyQueryKey(strategyId) });
      }
    });
  };

  const handleEditClick = (tradeId: number, currentNotes: string | null | undefined, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedTradeId(tradeId);
    setEditModeTradeId(tradeId);
    setEditingNotes(prev => ({ ...prev, [tradeId]: prev[tradeId] ?? (currentNotes || "") }));
  };

  const handleCancelEdit = (tradeId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditModeTradeId(null);
  };

  const handleSaveResult = (tradeId: number, currentTrade: { result: string; notes?: string | null }) => {
    const result = (editingResult[tradeId] || currentTrade.result) as TradeResult;
    const notes = editingNotes[tradeId] !== undefined ? editingNotes[tradeId] : (currentTrade.notes || "");

    updateMutation.mutate({
      strategyId,
      tradeId,
      data: { result, notes: notes || null }
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListTradesQueryKey(strategyId) });
        queryClient.invalidateQueries({ queryKey: getGetStrategyQueryKey(strategyId) });
        setEditModeTradeId(null);
      }
    });
  };

  const handleDeleteTrade = (tradeId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm("¿Eliminar este trade y su imagen?")) {
      deleteMutation.mutate({ strategyId, tradeId }, {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListTradesQueryKey(strategyId) });
          queryClient.invalidateQueries({ queryKey: getGetStrategyQueryKey(strategyId) });
        }
      });
    }
  };

  // Filter + Sort Logic
  const filteredTrades = useMemo(() => {
    if (!trades) return [];
    const filtered = trades.filter(t => {
      const yearMatch = yearFilter ? t.tradeDate.includes(yearFilter) : true;
      const monthMatch = monthFilter ? t.tradeDate.split(/[-/]/)[1] === monthFilter : true;
      const resultMatch = resultFilter ? t.result === resultFilter : true;
      return yearMatch && monthMatch && resultMatch;
    });

    // Sort by date + time from the filename (DD/MM/YYYY)
    filtered.sort((a, b) => {
      const toTs = (date: string, time: string) => {
        const [d, m, y] = date.split("/");
        const [hh = "00", mm = "00", ss = "00"] = (time || "").split(":");
        if (!d || !m || !y) return 0;
        return new Date(`${y}-${m}-${d}T${hh}:${mm}:${ss}`).getTime();
      };
      const diff = toTs(a.tradeDate, a.tradeTime) - toTs(b.tradeDate, b.tradeTime);
      return sortOrder === "asc" ? diff : -diff;
    });

    return filtered;
  }, [trades, yearFilter, monthFilter, resultFilter, sortOrder]);

  // Derived Stats
  const stats = useMemo(() => {
    const total = filteredTrades.length;
    const wins = filteredTrades.filter(t => t.result === "TP").length;
    const losses = total - wins;
    const winRate = total > 0 ? (wins / total) * 100 : 0;
    
    return { total, wins, losses, winRate };
  }, [filteredTrades]);

  // Unique Years & Months for filters
  const availableYears = useMemo(() => {
    if (!trades) return [];
    const years = new Set(trades.map(t => {
      const parts = t.tradeDate.split(/[-/]/);
      return parts[2]?.length === 4 ? parts[2] : parts[0]; // simplistic parsing
    }));
    return Array.from(years).filter(Boolean).sort().reverse();
  }, [trades]);

  // Close lightbox with Escape key
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxUrl(null);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  if (strategyLoading) return <Layout><div className="animate-pulse h-96 bg-white/5 rounded-2xl" /></Layout>;
  if (!strategy) return <Layout><div className="p-10 text-center">Estrategia no encontrada</div></Layout>;

  return (
    <Layout>
      {/* Header */}
      <div className="mb-8">
        <Link href={backPath} className="inline-flex items-center text-muted-foreground hover:text-white transition-colors mb-4 text-sm font-medium">
          <ArrowLeft className="w-4 h-4 mr-1" /> {backLabel}
        </Link>
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="text-4xl font-display font-bold text-white">{strategy.name}</h1>
            <p className="text-muted-foreground mt-1">Diario de Trading</p>
          </div>
          <Button variant="secondary" onClick={handleReload} isLoading={reloadMutation.isPending}>
            <RefreshCw className="w-4 h-4 mr-2" /> Recargar trades manuales
          </Button>
        </div>
      </div>

      {/* Upload Zone */}
      <div 
        {...getRootProps()} 
        className={`mb-8 border-2 border-dashed rounded-2xl p-10 text-center transition-all duration-300 cursor-pointer ${
          isDragActive ? 'border-primary bg-primary/10' : 'border-white/10 hover:border-white/20 bg-card/30'
        }`}
      >
        <input {...getInputProps()} />
        <div className="h-16 w-16 mx-auto bg-primary/10 rounded-full flex items-center justify-center mb-4">
          <UploadCloud className="h-8 w-8 text-primary" />
        </div>
        <h3 className="text-xl font-display font-semibold text-white mb-2">
          {isDragActive ? "Suelta las imágenes aquí" : "Arrastra y suelta capturas de trades"}
        </h3>
        <p className="text-muted-foreground text-sm max-w-md mx-auto">
          Sube archivos PNG o JPG. El nombre del archivo se analiza automáticamente para extraer instrumento, fecha, hora y resultado.
        </p>
        {uploadMutation.isPending && (
          <div className="mt-4 text-primary font-medium animate-pulse">Subiendo...</div>
        )}
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {[
          { label: "Total Trades", value: stats.total, color: "text-white" },
          { label: "Efectividad", value: `${stats.winRate.toFixed(1)}%`, color: stats.winRate >= 50 ? "text-success" : "text-destructive" },
          { label: "Total TP", value: stats.wins, color: "text-success" },
          { label: "Total SL", value: stats.losses, color: "text-destructive" },
        ].map(stat => (
          <Card key={stat.label} className="p-5 flex flex-col justify-center border-t-2 border-t-white/10">
            <span className="text-sm text-muted-foreground font-medium uppercase tracking-wider mb-1">{stat.label}</span>
            <span className={`text-3xl font-display font-bold ${stat.color}`}>{stat.value}</span>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <Card className="p-4 mb-8 flex flex-wrap gap-4 items-end bg-card/50">
        <div className="space-y-1">
          <label className="text-xs font-semibold text-muted-foreground uppercase">Año</label>
          <select 
            className="bg-background border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-primary min-w-[120px]"
            value={yearFilter} onChange={e => setYearFilter(e.target.value)}
          >
            <option value="">Todos</option>
            {availableYears.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-semibold text-muted-foreground uppercase">Mes</label>
          <select 
            className="bg-background border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-primary min-w-[120px]"
            value={monthFilter} onChange={e => setMonthFilter(e.target.value)}
          >
            <option value="">Todos</option>
            {Array.from({length: 12}).map((_, i) => {
              const m = (i + 1).toString().padStart(2, '0');
              return <option key={m} value={m}>{m}</option>;
            })}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-semibold text-muted-foreground uppercase">Resultado</label>
          <select 
            className="bg-background border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-primary min-w-[120px]"
            value={resultFilter} onChange={e => setResultFilter(e.target.value)}
          >
            <option value="">Todos</option>
            <option value="TP">Take Profit (TP)</option>
            <option value="SL">Stop Loss (SL)</option>
          </select>
        </div>
        <Button variant="ghost" onClick={() => { setYearFilter(""); setMonthFilter(""); setResultFilter(""); }} className="ml-auto">
          <FilterX className="w-4 h-4 mr-2" /> Limpiar filtros
        </Button>
      </Card>

      {/* Lightbox Modal */}
      <AnimatePresence>
        {lightboxUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 md:p-8"
            onClick={() => setLightboxUrl(null)}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 28 }}
              className="relative max-w-7xl w-full max-h-[90vh] flex items-center justify-center"
              onClick={e => e.stopPropagation()}
            >
              <img
                src={lightboxUrl}
                alt="Trade capture - expanded"
                className="max-w-full max-h-[85vh] object-contain rounded-xl shadow-2xl border border-white/10"
              />
              <button
                onClick={() => setLightboxUrl(null)}
                className="absolute -top-3 -right-3 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 flex items-center justify-center transition-colors text-white text-lg font-bold"
                title="Cerrar (Esc)"
              >
                ✕
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Trades Table */}
      <Card className="overflow-hidden border border-white/10">
        <div className="grid grid-cols-12 gap-4 p-4 border-b border-white/5 bg-white/5 font-semibold text-sm text-muted-foreground uppercase tracking-wider">
          <div className="col-span-4">Instrumento</div>
          <div className="col-span-4">
            <button
              onClick={() => setSortOrder(o => o === "asc" ? "desc" : "asc")}
              className="flex items-center gap-1.5 hover:text-white transition-colors group"
              title={sortOrder === "asc" ? "Orden: más antiguo primero — clic para invertir" : "Orden: más reciente primero — clic para invertir"}
            >
              Fecha
              <span className="flex flex-col gap-[1px]">
                <ArrowUp className={`w-3 h-3 transition-colors ${sortOrder === "asc" ? "text-primary" : "text-white/20 group-hover:text-white/40"}`} />
                <ArrowDown className={`w-3 h-3 transition-colors ${sortOrder === "desc" ? "text-primary" : "text-white/20 group-hover:text-white/40"}`} />
              </span>
            </button>
          </div>
          <div className="col-span-3">Resultado</div>
          <div className="col-span-1 text-right">Acción</div>
        </div>
        
        <div className="divide-y divide-white/5">
          {tradesLoading ? (
            <div className="p-10 text-center text-muted-foreground">Cargando trades...</div>
          ) : filteredTrades.length === 0 ? (
            <div className="p-16 flex flex-col items-center justify-center text-muted-foreground">
              <BarChart2 className="w-12 h-12 mb-4 opacity-50" />
              <p>No se encontraron trades con esos filtros</p>
            </div>
          ) : (
            filteredTrades.map(trade => {
              const isExpanded = expandedTradeId === trade.id;
              const currentEditResult = editingResult[trade.id] || trade.result;
              
              return (
                <div key={trade.id} className="group flex flex-col transition-colors hover:bg-white/[0.02]">
                  {/* Row Header */}
                  <div 
                    className="grid grid-cols-12 gap-4 p-4 items-center cursor-pointer"
                    onClick={() => setExpandedTradeId(isExpanded ? null : trade.id)}
                  >
                    <div className="col-span-4 font-display font-medium text-white flex items-center gap-3">
                      <ImageIcon className="w-4 h-4 text-muted-foreground" />
                      {trade.instrument || "Unknown"}
                    </div>
                    <div className="col-span-4 text-muted-foreground text-sm">
                      {trade.tradeDate}
                    </div>
                    <div className="col-span-3">
                      <Badge variant={trade.result === 'TP' ? 'success' : 'danger'} className="px-3">
                        {trade.result}
                      </Badge>
                    </div>
                    <div className="col-span-1 flex items-center justify-end gap-1">
                      {editModeTradeId === trade.id ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-white transition-colors"
                          onClick={(e) => handleCancelEdit(trade.id, e)}
                          title="Cancelar edición"
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-primary transition-colors"
                          onClick={(e) => handleEditClick(trade.id, trade.notes, e)}
                          title="Editar trade"
                        >
                          <Pencil className="w-4 h-4" />
                        </Button>
                      )}
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        className="h-8 w-8 text-muted-foreground hover:text-destructive transition-colors"
                        onClick={(e) => handleDeleteTrade(trade.id, e)}
                        title="Eliminar trade"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>

                  {/* Accordion Content */}
                  <AnimatePresence>
                    {isExpanded && (
                      <motion.div 
                        initial={{ height: 0, opacity: 0 }} 
                        animate={{ height: "auto", opacity: 1 }} 
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden bg-black/40 border-t border-white/5"
                      >
                        <div className="p-6 grid grid-cols-1 lg:grid-cols-3 gap-8">
                          {/* Left: image */}
                          <div
                            className="lg:col-span-2 rounded-xl overflow-hidden border border-white/10 bg-black/50 aspect-video flex items-center justify-center relative group/img cursor-zoom-in"
                            onClick={() => trade.imageUrl && setLightboxUrl(trade.imageUrl)}
                            title="Clic para ampliar"
                          >
                            {trade.imageUrl ? (
                              <>
                                <img src={trade.imageUrl} alt="Trade capture" className="w-full h-full object-contain" />
                                <div className="absolute inset-0 bg-black/0 group-hover/img:bg-black/20 transition-colors flex items-center justify-center pointer-events-none">
                                  <span className="opacity-0 group-hover/img:opacity-100 transition-opacity bg-black/70 text-white text-xs font-semibold px-3 py-1 rounded-full">
                                    Ver en grande
                                  </span>
                                </div>
                              </>
                            ) : (
                              <span className="text-muted-foreground">Sin imagen disponible</span>
                            )}
                          </div>
                          
                          {/* Right: view mode (no edit) */}
                          {editModeTradeId !== trade.id && (() => {
                            const parenMatch = trade.instrument?.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
                            const mercado = parenMatch ? parenMatch[1].trim() : (trade.instrument || "—");
                            const grafico = parenMatch ? parenMatch[2].trim() : null;
                            return (
                              <div className="flex flex-col gap-4 h-full">
                                {/* Info fields */}
                                <div className="grid grid-cols-1 gap-3">
                                  <div className="bg-white/5 rounded-lg px-3 py-2 border border-white/5">
                                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-0.5">Mercado</p>
                                    <p className="text-sm font-medium text-white">{mercado}</p>
                                  </div>
                                  {grafico && (
                                    <div className="bg-white/5 rounded-lg px-3 py-2 border border-white/5">
                                      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-0.5">Gráfico</p>
                                      <p className="text-sm font-medium text-white">{grafico}</p>
                                    </div>
                                  )}
                                  <div className="bg-white/5 rounded-lg px-3 py-2 border border-white/5">
                                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">Resultado</p>
                                    <Badge variant={trade.result === 'TP' ? 'success' : 'danger'} className="px-3">
                                      {trade.result === 'TP' ? 'Takeprofit' : 'Stoploss'}
                                    </Badge>
                                  </div>
                                </div>

                                {/* Notes (below info) */}
                                {trade.notes ? (
                                  <div className="flex-1">
                                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">Notas</p>
                                    <p className="text-sm text-white/80 whitespace-pre-wrap leading-relaxed bg-white/5 rounded-lg p-3 border border-white/5">
                                      {trade.notes}
                                    </p>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2 text-muted-foreground/40 mt-auto">
                                    <Pencil className="w-3.5 h-3.5 shrink-0" />
                                    <p className="text-xs">Sin notas — pulsa ✏️ para añadir</p>
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {/* Right: edit mode */}
                          {editModeTradeId === trade.id && (
                            <div className="flex flex-col gap-4">
                              <div>
                                <h4 className="text-sm font-semibold text-muted-foreground uppercase mb-3">Actualizar Resultado</h4>
                                <div className="flex gap-3">
                                  <Button 
                                    variant={currentEditResult === 'TP' ? 'success' : 'outline'}
                                    className="flex-1 h-14 text-base"
                                    onClick={() => setEditingResult({...editingResult, [trade.id]: 'TP'})}
                                  >
                                    <CheckCircle2 className="mr-2 h-4 w-4" /> TP
                                  </Button>
                                  <Button 
                                    variant={currentEditResult === 'SL' ? 'danger' : 'outline'}
                                    className="flex-1 h-14 text-base"
                                    onClick={() => setEditingResult({...editingResult, [trade.id]: 'SL'})}
                                  >
                                    <XCircle className="mr-2 h-4 w-4" /> SL
                                  </Button>
                                </div>
                              </div>

                              <div className="flex flex-col flex-1">
                                <h4 className="text-sm font-semibold text-muted-foreground uppercase mb-2">Notas</h4>
                                <textarea
                                  className="w-full flex-1 min-h-[120px] bg-white/5 border border-white/10 rounded-lg p-3 text-sm text-white placeholder-white/30 resize-none focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors"
                                  placeholder="Escribe aquí tus notas sobre este trade..."
                                  value={editingNotes[trade.id] ?? (trade.notes || "")}
                                  onChange={e => setEditingNotes(prev => ({ ...prev, [trade.id]: e.target.value }))}
                                  onClick={e => e.stopPropagation()}
                                />
                              </div>

                              <div className="mt-auto">
                                <Button 
                                  variant="primary" 
                                  className="w-full" 
                                  onClick={() => handleSaveResult(trade.id, trade)}
                                  isLoading={updateMutation.isPending}
                                >
                                  Guardar cambios
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })
          )}
        </div>
      </Card>
    </Layout>
  );
}
