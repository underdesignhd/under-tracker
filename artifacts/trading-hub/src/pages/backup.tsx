import { useRef, useState } from "react";
import { Layout } from "@/components/layout";
import { Button, Card } from "@/components/shared";
import { Download, Upload, CheckCircle2, AlertCircle, Loader2, DatabaseZap, FileArchive } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

type ImportStatus = "idle" | "loading" | "success" | "error";

interface ImportResult {
  importedStrategies: number;
  importedTrades: number;
  totalStrategies: number;
  totalTrades: number;
}

export default function BackupPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importStatus, setImportStatus] = useState<ImportStatus>("idle");
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState<string>("");
  const [isExporting, setIsExporting] = useState(false);

  // ── Export ──────────────────────────────────────────────────────────────
  async function handleExport() {
    setIsExporting(true);
    try {
      const res = await fetch(`/api/backup/export`);
      if (!res.ok) throw new Error("Error del servidor al exportar");
      const blob = await res.blob();
      const today = new Date().toISOString().slice(0, 10);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `undertracker-backup-${today}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert("Error al exportar: " + (e as Error).message);
    } finally {
      setIsExporting(false);
    }
  }

  // ── Import ──────────────────────────────────────────────────────────────
  async function handleImport(file: File) {
    setImportStatus("loading");
    setImportResult(null);
    setImportError("");
    try {
      const formData = new FormData();
      formData.append("backup", file);
      const res = await fetch(`/api/backup/import`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json() as { ok?: boolean; error?: string } & Partial<ImportResult>;
      if (!res.ok || !data.ok) throw new Error(data.error || "Error desconocido");
      setImportResult({
        importedStrategies: data.importedStrategies ?? 0,
        importedTrades: data.importedTrades ?? 0,
        totalStrategies: data.totalStrategies ?? 0,
        totalTrades: data.totalTrades ?? 0,
      });
      setImportStatus("success");
    } catch (e) {
      setImportError((e as Error).message);
      setImportStatus("error");
    }
  }

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    handleImport(file);
  }

  return (
    <Layout>
      <div className="max-w-2xl mx-auto py-8">
        <div className="mb-8">
          <h1 className="font-display font-bold text-3xl text-white mb-2 flex items-center gap-3">
            <DatabaseZap className="h-8 w-8 text-primary" />
            Copia de Seguridad
          </h1>
          <p className="text-muted-foreground">
            Exporta todos tus datos e imágenes en un archivo ZIP. Importa el archivo
            en cualquier instalación de Under Tracker para restaurar tu información.
          </p>
        </div>

        <div className="space-y-5">
          {/* Export */}
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0 }}>
            <Card className="p-6">
              <div className="flex items-start gap-4">
                <div className="h-12 w-12 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center flex-shrink-0">
                  <Download className="h-6 w-6 text-primary" />
                </div>
                <div className="flex-1">
                  <h2 className="font-semibold text-white text-lg mb-1">Exportar datos</h2>
                  <p className="text-sm text-muted-foreground mb-4">
                    Descarga un archivo ZIP con todas tus estrategias, trades e imágenes.
                    Úsalo como copia de seguridad o para migrar a otro equipo.
                  </p>
                  <Button onClick={handleExport} disabled={isExporting} className="gap-2">
                    {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                    {isExporting ? "Generando ZIP..." : "Descargar backup"}
                  </Button>
                </div>
              </div>
            </Card>
          </motion.div>

          {/* Import */}
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
            <Card className="p-6">
              <div className="flex items-start gap-4">
                <div className="h-12 w-12 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center flex-shrink-0">
                  <Upload className="h-6 w-6 text-blue-400" />
                </div>
                <div className="flex-1">
                  <h2 className="font-semibold text-white text-lg mb-1">Importar datos</h2>
                  <p className="text-sm text-muted-foreground mb-4">
                    Restaura un backup previamente exportado. Las estrategias y trades que ya
                    existen no se duplicarán — solo se añadirán los nuevos.
                  </p>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".zip"
                    className="hidden"
                    onChange={onFileChange}
                  />

                  <Button
                    variant="secondary"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={importStatus === "loading"}
                    className="gap-2"
                  >
                    {importStatus === "loading"
                      ? <Loader2 className="h-4 w-4 animate-spin" />
                      : <FileArchive className="h-4 w-4" />}
                    {importStatus === "loading" ? "Importando..." : "Seleccionar archivo ZIP"}
                  </Button>

                  <AnimatePresence mode="wait">
                    {importStatus === "success" && importResult && (
                      <motion.div
                        key="success"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className="mt-4 p-4 rounded-xl bg-success/10 border border-success/20 flex items-start gap-3"
                      >
                        <CheckCircle2 className="h-5 w-5 text-success flex-shrink-0 mt-0.5" />
                        <div>
                          <p className="text-sm font-semibold text-success mb-1">Importación completada</p>
                          <ul className="text-xs text-muted-foreground space-y-0.5">
                            <li>
                              Estrategias importadas: <span className="text-white font-medium">{importResult.importedStrategies}</span>
                              {" "}/ {importResult.totalStrategies} en el archivo
                            </li>
                            <li>
                              Trades importados: <span className="text-white font-medium">{importResult.importedTrades}</span>
                              {" "}/ {importResult.totalTrades} en el archivo
                            </li>
                            {importResult.totalStrategies - importResult.importedStrategies > 0 && (
                              <li className="text-yellow-500/80">
                                {importResult.totalStrategies - importResult.importedStrategies} estrategia(s) ya existían y no fueron duplicadas
                              </li>
                            )}
                          </ul>
                        </div>
                      </motion.div>
                    )}
                    {importStatus === "error" && (
                      <motion.div
                        key="error"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className="mt-4 p-4 rounded-xl bg-destructive/10 border border-destructive/20 flex items-start gap-3"
                      >
                        <AlertCircle className="h-5 w-5 text-destructive flex-shrink-0 mt-0.5" />
                        <div>
                          <p className="text-sm font-semibold text-destructive mb-1">Error al importar</p>
                          <p className="text-xs text-muted-foreground">{importError}</p>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </Card>
          </motion.div>

          {/* Info */}
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.16 }}>
            <Card className="p-5 bg-white/[0.02] border-white/5">
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">Contenido del backup</h3>
              <ul className="text-sm text-muted-foreground space-y-2">
                {[
                  "Todas las estrategias de Backtesting y Journal",
                  "Todos los trades con sus datos (fecha, instrumento, resultado)",
                  "Todas las imágenes de captura asociadas a cada trade",
                  "Archivo manifest.json con la versión del backup",
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary flex-shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </Card>
          </motion.div>
        </div>
      </div>
    </Layout>
  );
}
