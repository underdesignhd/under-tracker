import { useState } from "react";
import { Link } from "wouter";
import { Layout } from "@/components/layout";
import { Button, Card, Input, Label, Modal, Textarea } from "@/components/shared";
import { useListStrategies, useCreateStrategy, useDeleteStrategy, getListStrategiesQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus, Trash2, FolderOpen, Target, Percent } from "lucide-react";
import { motion } from "framer-motion";

const strategySchema = z.object({
  name: z.string().min(1, "El nombre es obligatorio"),
  description: z.string().optional(),
});

type StrategyForm = z.infer<typeof strategySchema>;

export default function Backtesting() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const queryClient = useQueryClient();

  const { data: strategies, isLoading, isError } = useListStrategies({ section: "backtesting" });
  const createMutation = useCreateStrategy();
  const deleteMutation = useDeleteStrategy();

  const form = useForm<StrategyForm>({
    resolver: zodResolver(strategySchema),
    defaultValues: { name: "", description: "" },
  });

  const onSubmit = (data: StrategyForm) => {
    createMutation.mutate(
      { data: { ...data, section: "backtesting" } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListStrategiesQueryKey({ section: "backtesting" }) });
          setIsModalOpen(false);
          form.reset();
        },
      }
    );
  };

  const handleDelete = (e: React.MouseEvent, id: number) => {
    e.preventDefault();
    if (confirm("¿Seguro que quieres eliminar esta estrategia y todos sus archivos?")) {
      deleteMutation.mutate(
        { id },
        {
          onSuccess: () => queryClient.invalidateQueries({ queryKey: getListStrategiesQueryKey({ section: "backtesting" }) }),
        }
      );
    }
  };

  return (
    <Layout>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-10 gap-4">
        <div>
          <h1 className="text-4xl font-display font-bold text-white">Backtesting</h1>
          <p className="text-muted-foreground mt-2">Gestiona y analiza tus estrategias de trading</p>
        </div>
        <Button variant="primary" onClick={() => setIsModalOpen(true)}>
          <Plus className="w-5 h-5 mr-2" />
          Nueva estrategia
        </Button>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="h-64 animate-pulse bg-white/5" />
          ))}
        </div>
      ) : isError ? (
        <Card className="p-16 text-center flex flex-col items-center justify-center border-dashed border-2 border-destructive/30">
          <div className="h-20 w-20 bg-destructive/10 rounded-full flex items-center justify-center mb-6">
            <FolderOpen className="h-10 w-10 text-destructive" />
          </div>
          <h3 className="text-2xl font-display font-bold text-white mb-2">Error de conexión</h3>
          <p className="text-muted-foreground mb-8 max-w-md">No se pudo conectar con el servidor. Verifica que el servidor esté corriendo y recarga la página.</p>
          <Button variant="primary" onClick={() => window.location.reload()}>Reintentar</Button>
        </Card>
      ) : !strategies || strategies.length === 0 ? (
        <Card className="p-16 text-center flex flex-col items-center justify-center border-dashed border-2">
          <div className="h-20 w-20 bg-primary/10 rounded-full flex items-center justify-center mb-6">
            <FolderOpen className="h-10 w-10 text-primary" />
          </div>
          <h3 className="text-2xl font-display font-bold text-white mb-2">Sin estrategias aún</h3>
          <p className="text-muted-foreground mb-8 max-w-md">Crea tu primera estrategia para registrar trades, subir capturas y analizar tu rendimiento.</p>
          <Button variant="primary" onClick={() => setIsModalOpen(true)}>Crear estrategia</Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {strategies?.map((strategy, i) => {
            const isWinning = strategy.winRate >= 50;
            return (
              <motion.div key={strategy.id} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <Link href={`/backtesting/${strategy.id}`} className="block">
                  <Card className="p-6 h-full flex flex-col hover:border-primary/50 transition-all duration-300 hover:shadow-xl group relative overflow-hidden">
                    {/* Glowing effect on hover */}
                    <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                    
                    <div className="flex justify-between items-start mb-4 relative z-10">
                      <div>
                        <h3 className="text-2xl font-display font-bold text-white group-hover:text-primary transition-colors">{strategy.name}</h3>
                        {strategy.description && (
                          <p className="text-muted-foreground text-sm mt-1 line-clamp-2">{strategy.description}</p>
                        )}
                      </div>
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 -mt-2 -mr-2"
                        onClick={(e) => handleDelete(e, strategy.id)}
                      >
                        <Trash2 className="w-5 h-5" />
                      </Button>
                    </div>
                    
                    <div className="mt-auto pt-6 grid grid-cols-2 gap-4 relative z-10">
                      <div className="bg-background/50 rounded-xl p-3 border border-white/5">
                        <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1 uppercase tracking-wider font-semibold">
                          <Target className="w-3.5 h-3.5" /> Trades
                        </div>
                        <div className="text-2xl font-display text-white">{strategy.totalTrades}</div>
                      </div>
                      
                      <div className={`bg-background/50 rounded-xl p-3 border border-white/5 ${isWinning ? 'border-b-success/50' : 'border-b-destructive/50'}`}>
                        <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1 uppercase tracking-wider font-semibold">
                          <Percent className="w-3.5 h-3.5" /> Win Rate
                        </div>
                        <div className={`text-2xl font-display ${isWinning ? 'text-success' : 'text-destructive'}`}>
                          {strategy.winRate.toFixed(1)}%
                        </div>
                      </div>
                    </div>
                  </Card>
                </Link>
              </motion.div>
            );
          })}
        </div>
      )}

      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title="Nueva estrategia">
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 mt-4">
          <div>
            <Label htmlFor="name">Nombre de la estrategia</Label>
            <Input id="name" placeholder="Ej: London Breakout" {...form.register("name")} />
            {form.formState.errors.name && (
              <p className="text-destructive text-sm mt-1">{form.formState.errors.name.message}</p>
            )}
          </div>
          <div>
            <Label htmlFor="description">Descripción (Opcional)</Label>
            <Textarea id="description" placeholder="Describe brevemente las reglas..." {...form.register("description")} />
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="ghost" onClick={() => setIsModalOpen(false)}>Cancelar</Button>
            <Button type="submit" variant="primary" isLoading={createMutation.isPending}>Crear</Button>
          </div>
        </form>
      </Modal>
    </Layout>
  );
}
