import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { useTenantContext } from '../contexts/TenantContext';
import { garantirClienteCadastrado, sincronizarClientesDeServicosPendentes } from '../services/servicoDbSync';
import { deduplicarServicos, sincronizarAdiantamentosServicos } from '../services/servicoDeduplicacaoHelper';
import { persistirServicoSupabase, mesclarServicosLocaisERemotos } from '../services/servicoPersistenciaService';
import { excluirServicoCompletoPorId } from '../services/servicoExclusaoService';
import { aplicarFiltroTenant } from '../utils/tenantFilter';
import { gerarUuidV4 } from '../utils/uuid';
import { calcularTotaisListaServicos } from '../utils/servicoCalculos';
import type { ServicoHorimetro } from '../types/servicoHorimetro.types';

import { salvarServicosCache, obterServicosCache, obterServicosExcluidos, registrarServicoExcluido } from './servicosStorageCache';

export function useServicosHorimetro() {
  const { tenantAtivoId } = useTenantContext();
  const [servicos, setServicos] = useState<ServicoHorimetro[]>(() => obterServicosCache(tenantAtivoId));
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const carregarServicos = useCallback(async (silencioso = false) => {
    if (!tenantAtivoId) { setServicos([]); if (!silencioso) setIsLoading(false); return; }
    try {
      if (!silencioso) setIsLoading(true);
      setError(null);
      const tId = tenantAtivoId;

      const q = aplicarFiltroTenant(supabase.from('servicos_horimetro').select('*'), tId);
      const { data, error: err } = await q.order('created_at', { ascending: false });

      if (!err && Array.isArray(data)) {
        const excluidos = obterServicosExcluidos(tId);
        const locais = obterServicosCache(tId).filter((l) => !excluidos.has(l.id));
        const remotos = data.filter((r) => !excluidos.has(r.id));
        const mesclados = mesclarServicosLocaisERemotos(remotos, locais);
        const { lista } = deduplicarServicos(mesclados);
        sincronizarAdiantamentosServicos(lista);
        setServicos(lista);
        salvarServicosCache(tId, lista);

        const idsRemotos = new Set(data.map((r) => r.id));
        locais.filter((l) => !idsRemotos.has(l.id)).forEach((p) => persistirServicoSupabase({ ...p, tenant_id: p.tenant_id || tId }).catch(() => {}));
        if (lista.length > 0) sincronizarClientesDeServicosPendentes(lista, tId).catch(() => {});
      }
    } catch (err: unknown) {
      console.warn('Aviso ao carregar serviços por horímetro:', err);
    } finally {
      if (!silencioso) setIsLoading(false);
    }
  }, [tenantAtivoId]);

  const salvarServico = async (servico: Partial<ServicoHorimetro>) => {
    try {
      const now = new Date().toISOString();
      const currentList = [...servicos];
      if (!tenantAtivoId) return { success: false, error: 'Empresa ativa não identificada.' };
      const tId = tenantAtivoId;

      if (servico.cliente_nome) {
        const cliId = await garantirClienteCadastrado(servico.cliente_nome, servico.cliente_documento, servico.cliente_telefone, tId);
        if (cliId) servico.cliente_id = cliId;
      }

      let updated: ServicoHorimetro;
      if (servico.id) {
        const idx = currentList.findIndex((s) => s.id === servico.id);
        updated = { ...(idx >= 0 ? currentList[idx] : {}), ...servico, tenant_id: tId, updated_at: now } as ServicoHorimetro;
        if (idx >= 0) currentList[idx] = updated;
        else currentList.unshift(updated);
      } else {
        const newId = gerarUuidV4();
        updated = { ...servico, id: newId, tenant_id: tId, created_at: now, updated_at: now } as ServicoHorimetro;
        currentList.unshift(updated);
      }

      const persistRes = await persistirServicoSupabase(updated);
      if (!persistRes.success) {
        return { success: false, error: persistRes.error || 'Erro ao persistir no Supabase' };
      }
      const finalUpdated = persistRes.data || updated;
      const finalIdx = currentList.findIndex((s) => s.id === finalUpdated.id);
      if (finalIdx >= 0) currentList[finalIdx] = finalUpdated;
      const { lista } = deduplicarServicos(currentList);
      setServicos(lista);
      salvarServicosCache(tId, lista);
      return { success: true, data: finalUpdated };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : 'Erro ao salvar serviço' };
    }
  };

  const excluirServico = async (id: string) => {
    if (!tenantAtivoId) return { success: false, error: 'Empresa ativa não identificada.' };
    try {
      const tId = tenantAtivoId;
      const res = await excluirServicoCompletoPorId(id, tId);
      if (!res.success) return res;
      registrarServicoExcluido(tId, id);
      const filtered = servicos.filter((s) => s.id !== id);
      setServicos(filtered);
      salvarServicosCache(tId, filtered);
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : 'Erro ao excluir serviço' };
    }
  };

  useEffect(() => {
    setServicos(obterServicosCache(tenantAtivoId));
    carregarServicos(false);

    let ultimoCarregamento = Date.now();
    const handleRevalidar = () => {
      if (Date.now() - ultimoCarregamento < 15000) return;
      ultimoCarregamento = Date.now();
      carregarServicos(true);
    };
    const handleVisibility = () => { if (document.visibilityState === 'visible') handleRevalidar(); };
    window.addEventListener('focus', handleRevalidar);
    document.addEventListener('visibilitychange', handleVisibility);

    const ch = supabase.channel(`rt_serv_${tenantAtivoId || 'glb'}_${Math.random().toString(36).slice(2, 8)}`);
    try { ch.on('postgres_changes', { event: '*', schema: 'public', table: 'servicos_horimetro' }, () => { carregarServicos(true); }).subscribe(); } catch {}
    return () => {
      window.removeEventListener('focus', handleRevalidar);
      document.removeEventListener('visibilitychange', handleVisibility);
      try { supabase.removeChannel(ch); } catch {}
    };
  }, [tenantAtivoId, carregarServicos]);

  const metricas = calcularTotaisListaServicos(servicos);
  return { servicos, isLoading, error, salvarServico, excluirServico, refetch: carregarServicos, metricas };
}
