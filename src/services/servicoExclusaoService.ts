import { supabase } from '../lib/supabase';

const DELETED_KEY = (tId: string) => `terragest_servicos_excluidos_${tId}`;

export function obterIdsServicosExcluidos(tId: string): Set<string> {
  if (typeof window === 'undefined' || !tId) return new Set();
  try {
    const raw = JSON.parse(localStorage.getItem(DELETED_KEY(tId)) || '[]');
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

export function marcarServicoExcluidoLocal(tId: string, id: string): void {
  if (typeof window === 'undefined' || !tId || !id) return;
  try {
    const set = obterIdsServicosExcluidos(tId);
    set.add(id);
    localStorage.setItem(DELETED_KEY(tId), JSON.stringify(Array.from(set).slice(-200)));
  } catch {}
}

/**
 * Exclui de forma cirúrgica e completa APENAS um serviço específico (por ID)
 * e os registros filhos vinculados estritamente a esse ID, sem afetar outros
 * serviços do mesmo cliente.
 */
export async function excluirServicoCompletoPorId(
  id: string,
  tenantId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    // 1. Coleta vínculos de abastecimentos exclusivamente deste serviço (por ID)
    const { data: srvRow } = await supabase
      .from('servicos_horimetro')
      .select('id, abastecimentos_ids')
      .eq('id', id)
      .maybeSingle();

    const abastIds = new Set<string>(Array.isArray(srvRow?.abastecimentos_ids) ? srvRow.abastecimentos_ids : []);

    const { data: abastByFk } = await supabase.from('abastecimentos').select('id').eq('servico_id', id);
    (abastByFk || []).forEach((a) => abastIds.add(a.id));

    const { data: abastByRef } = await supabase.from('abastecimentos').select('id').ilike('numero_requisicao_nf', `%[REF:${id}%`);
    (abastByRef || []).forEach((a) => abastIds.add(a.id));

    // 2. Desvincula agenda operacional e orçamentos (se houver) para não bloquear FK
    await Promise.allSettled([
      supabase.from('agenda_operacional').update({ servico_id: null }).eq('servico_id', id),
      supabase.from('orcamentos').update({ servico_id: null }).eq('servico_id', id)
    ]);

    // 3. Exclui filhos vinculados estritamente a este ID
    if (abastIds.size > 0) {
      const idsArr = Array.from(abastIds);
      for (const abId of idsArr) {
        await supabase.from('contas_pagar').delete().ilike('observacoes', `%[ABAST:${abId}]%`);
        await supabase.from('contas_pagar').delete().ilike('observacoes', `%[ABAST_${abId}]%`);
      }
      await supabase.from('abastecimentos').delete().in('id', idsArr);
    }

    await supabase.from('medicoes').delete().ilike('observacoes', `%[REF:${id}]%`);
    await supabase.from('contas_pagar').delete().ilike('observacoes', `%[REF:${id}]%`);

    // 4. Exclui o serviço principal por ID e valida retorno real do Supabase
    const { error: delErr } = await supabase.from('servicos_horimetro').delete().eq('id', id);
    if (delErr) {
      return { success: false, error: `Falha ao excluir no banco: ${delErr.message}` };
    }

    // 5. Marca como excluído localmente e remove de qualquer cache local
    marcarServicoExcluidoLocal(tenantId, id);
    if (typeof window !== 'undefined') {
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('terragest_servicos_horimetro_')) {
            const parsed = JSON.parse(localStorage.getItem(key) || '[]');
            if (Array.isArray(parsed)) {
              localStorage.setItem(key, JSON.stringify(parsed.filter((s: { id?: string }) => s?.id !== id)));
            }
          }
        }
      } catch {}
    }

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao excluir serviço' };
  }
}
