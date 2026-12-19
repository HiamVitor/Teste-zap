import { Fragment, useMemo, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { formatDateTime, formatPhone } from '../lib/format.ts';
import type { MessageLog } from '../types.ts';

interface LogsViewProps {
  logs: MessageLog[];
  whatsappConnected: boolean;
  onRetry: (logId: string) => Promise<void>;
  onClearAll: () => Promise<void>;
}

export function LogsView({ logs, whatsappConnected, onRetry, onClearAll }: LogsViewProps) {
  const [filter, setFilter] = useState<'all' | 'sent' | 'failed'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    if (filter === 'all') return logs;
    return logs.filter((l) => l.state === filter);
  }, [logs, filter]);

  const counts = useMemo(
    () => ({
      all: logs.length,
      sent: logs.filter((l) => l.state === 'sent').length,
      failed: logs.filter((l) => l.state === 'failed').length,
    }),
    [logs]
  );

  async function handleRetry(id: string) {
    setRetryingId(id);
    try {
      await onRetry(id);
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#ECEFED]">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filter === 'all' ? 'bg-white text-[#141A16] shadow-xs' : 'text-[#525D56] hover:text-[#141A16]'
            }`}
          >
            Todos ({counts.all})
          </button>
          <button
            type="button"
            onClick={() => setFilter('sent')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filter === 'sent' ? 'bg-white text-[#141A16] shadow-xs' : 'text-[#525D56] hover:text-[#141A16]'
            }`}
          >
            Enviados ({counts.sent})
          </button>
          <button
            type="button"
            onClick={() => setFilter('failed')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filter === 'failed' ? 'bg-white text-[#141A16] shadow-xs' : 'text-[#525D56] hover:text-[#141A16]'
            }`}
          >
            Com falha ({counts.failed})
          </button>
        </div>

        {logs.length > 0 && (
          confirmClear ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-3 py-1.5 text-xs font-medium text-[#4B554F] hover:bg-[#ECEFED] rounded-lg transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onClearAll();
                  setConfirmClear(false);
                }}
                className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
              >
                Limpar tudo
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#5C6660] hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Limpar histórico
            </button>
          )
        )}
      </div>

      <div className="rounded-xl bg-white border border-[#E2E6E3] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-base font-medium text-[#141A16]">
              Nenhuma mensagem registrada ainda
            </p>
            <p className="text-sm text-[#5C6660] mt-1">
              Cada disparo automático feito ao mudar o status de um pedido aparecerá aqui com o horário e resultado real.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#ECEFED] bg-[#FAFBF9] text-xs font-medium text-[#5C6660]">
                  <th className="py-3 px-4 whitespace-nowrap">Data e hora</th>
                  <th className="py-3 px-4 whitespace-nowrap">Pedido</th>
                  <th className="py-3 px-4 whitespace-nowrap">Destinatário</th>
                  <th className="py-3 px-4 whitespace-nowrap">Evento</th>
                  <th className="py-3 px-4 whitespace-nowrap">Resultado</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFED] text-sm">
                {filtered.map((log) => {
                  const expanded = expandedId === log.id;
                  return (
                    <Fragment key={log.id}>
                      <tr
                        onClick={() => setExpandedId(expanded ? null : log.id)}
                        className="hover:bg-[#FAFBF9] transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4 font-mono text-xs text-[#4B554F] tabular-nums whitespace-nowrap">
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#141A16] tabular-nums whitespace-nowrap">
                          {log.orderCode || '—'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#141A16]">{log.customerName}</div>
                          <div className="font-mono text-xs text-[#5C6660] tabular-nums">
                            {formatPhone(log.phone)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#2A332D] whitespace-nowrap">
                          {log.statusLabel}
                          <span className="text-[#8B968F]">
                            {' · '}
                            {log.trigger === 'auto'
                              ? 'Automático'
                              : log.trigger === 'test'
                                ? 'Teste'
                                : 'Manual'}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              log.state === 'sent' ? 'text-[#0E703B]' : 'text-red-700'
                            }`}
                          >
                            {log.state === 'sent' ? 'Enviada' : 'Falhou'}
                          </span>
                        </td>
                        <td
                          className="py-3 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {log.state === 'failed' ? (
                            <button
                              type="button"
                              disabled={!whatsappConnected || retryingId === log.id}
                              onClick={() => void handleRetry(log.id)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#141A16] bg-[#F2F4F2] hover:bg-[#E5EAE6] rounded-lg transition-colors disabled:opacity-45"
                            >
                              <RefreshCw
                                className={`w-3 h-3 ${retryingId === log.id ? 'animate-spin' : ''}`}
                              />
                              Reenviar
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setExpandedId(expanded ? null : log.id)}
                              className="text-xs text-[#5C6660] hover:text-[#141A16]"
                            >
                              {expanded ? 'Ocultar' : 'Ver texto'}
                            </button>
                          )}
                        </td>
                      </tr>
                      {expanded && (
                        <tr className="bg-[#FAFBF9]">
                          <td colSpan={6} className="px-4 py-3.5 space-y-2">
                            <p className="text-xs font-medium text-[#4B554F]">
                              Conteúdo enviado:
                            </p>
                            <p className="text-sm text-[#141A16] whitespace-pre-wrap leading-relaxed max-w-3xl">
                              {log.message}
                            </p>
                            {log.error && (
                              <p className="text-xs text-red-700 pt-1">
                                Motivo da falha: {log.error}
                              </p>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
