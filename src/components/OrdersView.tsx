import { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { formatPhone, formatTimeOnly, getToneClasses } from '../lib/format.ts';
import type { MessageLog, OrderRecord, StatusDefinition, WhatsAppState } from '../types.ts';

interface OrdersViewProps {
  orders: OrderRecord[];
  statuses: StatusDefinition[];
  logs: MessageLog[];
  whatsapp: WhatsAppState;
  onChangeStatus: (orderId: string, statusId: string) => Promise<void>;
  onToggleNotify: (order: OrderRecord) => Promise<void>;
  onOpenNewOrder: () => void;
  onEditOrder: (order: OrderRecord) => void;
  onDeleteOrder: (order: OrderRecord) => Promise<void>;
  onOpenQuickMessage: (order: OrderRecord) => void;
  onGoToConnection: () => void;
}

export function OrdersView({
  orders,
  statuses,
  logs,
  whatsapp,
  onChangeStatus,
  onToggleNotify,
  onOpenNewOrder,
  onEditOrder,
  onDeleteOrder,
  onOpenQuickMessage,
  onGoToConnection,
}: OrdersViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const statusMap = useMemo(() => {
    const map = new Map<string, StatusDefinition>();
    for (const s of statuses) map.set(s.id, s);
    return map;
  }, [statuses]);

  const metrics = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const outForDelivery = orders.filter((o) => o.statusId === 'saindo_entrega').length;
    const sentToday = logs.filter(
      (l) => l.state === 'sent' && l.createdAt.startsWith(todayPrefix)
    ).length;
    const failedTotal = logs.filter((l) => l.state === 'failed').length;
    return {
      totalOrders: orders.length,
      outForDelivery,
      sentToday,
      failedTotal,
    };
  }, [orders, logs]);

  const filteredOrders = useMemo(() => {
    const term = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'all' && order.statusId !== statusFilter) return false;
      if (!term) return true;
      return (
        order.customerName.toLowerCase().includes(term) ||
        order.code.toLowerCase().includes(term) ||
        order.phone.includes(term.replace(/\D/g, '')) ||
        order.items.toLowerCase().includes(term) ||
        order.address.toLowerCase().includes(term)
      );
    });
  }, [orders, search, statusFilter]);

  async function handleStatusClick(orderId: string, statusId: string) {
    const key = `${orderId}:${statusId}`;
    setPendingKey(key);
    try {
      await onChangeStatus(orderId, statusId);
    } finally {
      setPendingKey(null);
    }
  }

  const isConnected = whatsapp.phase === 'connected';

  return (
    <div className="space-y-5">
      {/* Resumo limpo sem caixas aninhadas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 bg-white border border-[#E2E6E3] rounded-xl px-6 py-4 divide-y lg:divide-y-0 lg:divide-x divide-[#ECEFED]">
        <div className="pr-4 pb-2 lg:pb-0">
          <p className="text-xs text-[#5C6660]">Pedidos ativos</p>
          <p className="text-2xl font-semibold text-[#141A16] tabular-nums mt-0.5">
            {metrics.totalOrders}
          </p>
        </div>
        <div className="lg:pl-6 pr-4 pb-2 lg:pb-0">
          <p className="text-xs text-[#5C6660]">Saindo para entrega</p>
          <p className="text-2xl font-semibold text-[#0E703B] tabular-nums mt-0.5">
            {metrics.outForDelivery}
          </p>
        </div>
        <div className="lg:pl-6 pr-4 pt-3 lg:pt-0">
          <p className="text-xs text-[#5C6660]">Mensagens enviadas hoje</p>
          <p className="text-2xl font-semibold text-[#141A16] tabular-nums mt-0.5">
            {metrics.sentToday}
          </p>
        </div>
        <div className="lg:pl-6 pt-3 lg:pt-0">
          <p className="text-xs text-[#5C6660]">Envios com falha</p>
          <p
            className={`text-2xl font-semibold tabular-nums mt-0.5 ${
              metrics.failedTotal > 0 ? 'text-red-700' : 'text-[#141A16]'
            }`}
          >
            {metrics.failedTotal}
          </p>
        </div>
      </div>

      {/* Aviso objetivo quando WhatsApp não está conectado */}
      {!isConnected && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-[#FFFBF2] border border-[#F0DFB6] px-5 py-3.5">
          <div className="flex items-start sm:items-center gap-3 text-sm text-[#6B4E0C]">
            <WifiOff className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              WhatsApp desconectado. Você ainda pode atualizar os status agora, mas conecte via QR Code ou número para disparar as mensagens automáticas.
            </span>
          </div>
          <button
            type="button"
            onClick={onGoToConnection}
            className="self-start sm:self-center px-3.5 py-2 text-xs font-medium text-[#141A16] bg-white border border-[#E2CFA0] hover:bg-[#FDF6E3] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Conectar WhatsApp
          </button>
        </div>
      )}

      {/* Barra de busca e filtros de status */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative w-full lg:max-w-sm">
          <Search className="w-4 h-4 text-[#7B857F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente, pedido ou telefone..."
            className="w-full rounded-lg border border-[#D8DED9] bg-white pl-9 pr-3.5 py-2 text-sm text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/20 focus:border-[#128C4A]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#ECEFED] overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              statusFilter === 'all'
                ? 'bg-white text-[#141A16] shadow-xs'
                : 'text-[#525D56] hover:text-[#141A16]'
            }`}
          >
            Todos ({orders.length})
          </button>
          {statuses.map((st) => {
            const count = orders.filter((o) => o.statusId === st.id).length;
            const active = statusFilter === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-[#141A16] shadow-xs'
                    : 'text-[#525D56] hover:text-[#141A16]'
                }`}
              >
                {st.shortLabel} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Lista de pedidos com botões de disparo automático */}
      <div className="rounded-xl bg-white border border-[#E2E6E3] divide-y divide-[#ECEFED] overflow-hidden">
        {filteredOrders.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-base font-medium text-[#141A16]">
              {orders.length === 0
                ? 'Nenhum pedido cadastrado ainda'
                : 'Nenhum pedido corresponde ao filtro'}
            </p>
            <p className="text-sm text-[#5C6660] mt-1 max-w-md mx-auto">
              {orders.length === 0
                ? 'Cadastre um cliente com número de WhatsApp para disparar mensagens automáticas ao mudar o status.'
                : 'Limpe a busca ou troque o filtro de etapa para ver todos os pedidos.'}
            </p>
            {orders.length === 0 && (
              <button
                type="button"
                onClick={onOpenNewOrder}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#128C4A] hover:bg-[#0E703B] rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" />
                Cadastrar primeiro pedido
              </button>
            )}
          </div>
        ) : (
          filteredOrders.map((order) => {
            const currentStatus = statusMap.get(order.statusId);
            const currentTone = currentStatus ? getToneClasses(currentStatus.tone) : getToneClasses('slate');

            return (
              <article
                key={order.id}
                className="px-5 py-4 hover:bg-[#FAFBF9] transition-colors space-y-3.5"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <span className="font-mono text-sm font-semibold text-[#141A16] tabular-nums">
                        {order.code}
                      </span>
                      <h3 className="text-base font-semibold text-[#141A16]">
                        {order.customerName}
                      </h3>
                      <span className="text-[#B8C1BB]" aria-hidden="true">·</span>
                      <span className="font-mono text-xs text-[#4B554F] tabular-nums">
                        {formatPhone(order.phone)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C6660]">
                      {order.items && <span>{order.items}</span>}
                      {order.items && order.address && <span aria-hidden="true">·</span>}
                      {order.address && <span>{order.address}</span>}
                      {order.eta && (
                        <>
                          {(order.items || order.address) && <span aria-hidden="true">·</span>}
                          <span>Previsão: {order.eta}</span>
                        </>
                      )}
                      {order.notes && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Obs.: {order.notes}</span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs pt-0.5">
                      <span className={`font-medium ${currentTone.labelText}`}>
                        Etapa atual: {currentStatus?.label || order.statusId}
                      </span>
                      {order.lastMessageAt && (
                        <>
                          <span className="text-[#B8C1BB]" aria-hidden="true">·</span>
                          <span
                            className={
                              order.lastMessageState === 'sent'
                                ? 'text-[#0E703B] tabular-nums'
                                : 'text-red-700 tabular-nums'
                            }
                          >
                            {order.lastMessageState === 'sent'
                              ? `Último aviso enviado às ${formatTimeOnly(order.lastMessageAt)}`
                              : `Falha no último aviso às ${formatTimeOnly(order.lastMessageAt)}`}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Ações secundárias da linha */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onToggleNotify(order)}
                      title={
                        order.notifyEnabled
                          ? 'Aviso automático ativado (clique para silenciar)'
                          : 'Aviso automático silenciado (clique para ativar)'
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        order.notifyEnabled
                          ? 'border-[#D4DBD6] text-[#2A332D] bg-white hover:bg-[#F2F4F2]'
                          : 'border-[#E2E6E3] text-[#7B857F] bg-[#F4F6F4] hover:text-[#141A16]'
                      }`}
                    >
                      {order.notifyEnabled ? (
                        <>
                          <Bell className="w-3.5 h-3.5 text-[#128C4A]" />
                          Auto ativo
                        </>
                      ) : (
                        <>
                          <BellOff className="w-3.5 h-3.5" />
                          Silenciado
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenQuickMessage(order)}
                      title="Enviar mensagem personalizada"
                      className="p-2 rounded-lg text-[#4B554F] hover:text-[#141A16] hover:bg-[#EEF1EE] transition-colors"
                      aria-label={`Enviar mensagem para ${order.customerName}`}
                    >
                      <MessageSquare className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onEditOrder(order)}
                      title="Editar pedido e telefone"
                      className="p-2 rounded-lg text-[#4B554F] hover:text-[#141A16] hover:bg-[#EEF1EE] transition-colors"
                      aria-label={`Editar ${order.code}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>

                    {confirmDeleteId === order.id ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteOrder(order);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
                      >
                        Confirmar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(order.id)}
                        title="Excluir pedido"
                        className="p-2 rounded-lg text-[#5C6660] hover:text-red-700 hover:bg-red-50 transition-colors"
                        aria-label={`Excluir ${order.code}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Botões de status que disparam o WhatsApp automaticamente */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {statuses.map((st) => {
                    const isActive = order.statusId === st.id;
                    const isPending = pendingKey === `${order.id}:${st.id}`;
                    const tone = getToneClasses(st.tone);

                    return (
                      <button
                        key={st.id}
                        type="button"
                        disabled={pendingKey !== null}
                        onClick={() => void handleStatusClick(order.id, st.id)}
                        title={
                          st.autoSend && order.notifyEnabled
                            ? `Mudar para "${st.label}" e enviar WhatsApp automaticamente`
                            : `Mudar para "${st.label}" sem envio automático`
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-wait ${
                          isActive ? tone.activeBtn : tone.idleBtn
                        }`}
                      >
                        {isPending && <Loader2 className="w-3 h-3 animate-spin" />}
                        {st.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
