import { describe, expect, it } from 'vitest';
import { notificacoes } from './notificacoes.ts';

describe('notificações', () => {
  it('avisa contas, manutenção e inventário e some quando resolvido', () => {
    const db: Record<string, Record<string, string>[]> = {
      financeiro: [{ id: 'f1', tipo: 'Despesa', descricao: 'Adubo', valor: '1000', status: 'Pendente', vencimento: '2026-12-25' }, { id: 'f2', tipo: 'Despesa', descricao: 'Pago', valor: '5', status: 'Realizado', vencimento: '2026-12-22' }],
      manutencoes: [{ id: 'm1', data: '2026-06-01', maquina: 'x', tipo: 'Revisão', proximo: '2026-12-20' }],
    };
    const ciclos = { '2025/26': { tipos: ['Verão' as const], estado: { Verão: { status: 'finalizada' as const, estoque: 'nao_conferido' as const } } } };
    const ns = notificacoes(db, () => 'Trator', { hoje: '2026-12-21', antecedencia: 7, ciclos });
    expect(ns.map((x) => x.grupo)).toEqual(['Máquinas', 'Contas', 'Estoque']);
    expect(ns[0].nivel).toBe('atrasado');
    db.financeiro[0].status = 'Realizado';
    expect(notificacoes(db, () => 'Trator', { hoje: '2026-12-21', antecedencia: 3 }).map((x) => x.grupo)).toEqual(['Máquinas']);
  });
});
