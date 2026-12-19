import { useCallback, useEffect, useState } from 'react';
import {
  History,
  Menu,
  MessageSquareText,
  Package,
  Plus,
  Smartphone,
  X,
} from 'lucide-react';
import { ConnectionView } from './components/ConnectionView.tsx';
import { LogsView } from './components/LogsView.tsx';
import { OrderModal } from './components/OrderModal.tsx';
import { OrdersView } from './components/OrdersView.tsx';
import { QuickMessageModal } from './components/QuickMessageModal.tsx';
import { TemplatesView } from './components/TemplatesView.tsx';
import { apiRequest, getPhaseMeta } from './lib/format.ts';
import type {
  AppSettings,
  BootstrapPayload,
  DispatchOutcome,
  MessageLog,
  OrderRecord,
  StatusDefinition,
  StatusTone,
  WhatsAppState,
} from './types.ts';

type ActiveTab = 'orders' | 'connection' | 'templates' | 'logs';

interface ToastState {
  id: number;
  kind: 'success' | 'error' | 'info';
  message: string;
}

const DEFAULT_WHATSAPP: WhatsAppState = {
  phase: 'disconnected',
  mode: null,
  qrDataUrl: null,
  pairingCode: null,
  pairingPhone: null,
  connectedPhone: null,
  connectedName: null,
  connectedAt: null,
  hasSavedSession: false,
  reconnectAttempt: 0,
  nextReconnectInSec: null,
  lastError: null,
  lastEventAt: new Date().toISOString(),
  keepAliveActive: false,
};

const DEFAULT_SETTINGS: AppSettings = {
  businessName: 'RotaZap Entregas',
  autoReconnect: true,
  defaultCountryCode: '55',
  autoStartSession: true,
};

export default function App() {
  const [tab, setTab] = useState<ActiveTab>('orders');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [whatsapp, setWhatsapp] = useState<WhatsAppState>(DEFAULT_WHATSAPP);
  const [statuses, setStatuses] = useState<StatusDefinition[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [logs, setLogs] = useState<MessageLog[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<OrderRecord | null>(null);
  const [quickMsgOrder, setQuickMsgOrder] = useState<OrderRecord | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((kind: ToastState['kind'], message: string) => {
    const id = Date.now();
    setToast({ id, kind, message });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }, []);

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiRequest<BootstrapPayload & { error?: string }>('/api/bootstrap');
      if (!res.ok) {
        throw new Error(res.data.error || 'Falha ao carregar dados do servidor.');
      }
      setWhatsapp(res.data.whatsapp);
      setStatuses(res.data.statuses);
      setOrders(res.data.orders);
      setLogs(res.data.logs);
      setSettings(res.data.settings);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Não foi possível conectar ao servidor local.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();

    const source = new EventSource('/api/events');
    source.addEventListener('whatsapp', (evt) => {
      try {
        const next = JSON.parse((evt as MessageEvent).data) as WhatsAppState;
        setWhatsapp(next);
      } catch {
        // Ignora evento inválido
      }
    });
    source.addEventListener('orders', (evt) => {
      try {
        const next = JSON.parse((evt as MessageEvent).data) as OrderRecord[];
        setOrders(next);
      } catch {
        // Ignora
      }
    });
    source.addEventListener('statuses', (evt) => {
      try {
        const next = JSON.parse((evt as MessageEvent).data) as StatusDefinition[];
        setStatuses(next);
      } catch {
        // Ignora
      }
    });
    source.addEventListener('settings', (evt) => {
      try {
        const next = JSON.parse((evt as MessageEvent).data) as AppSettings;
        setSettings(next);
      } catch {
        // Ignora
      }
    });
    source.addEventListener('log', (evt) => {
      try {
        const next = JSON.parse((evt as MessageEvent).data) as MessageLog;
        setLogs((prev) => {
          const exists = prev.some((l) => l.id === next.id);
          if (exists) return prev.map((l) => (l.id === next.id ? next : l));
          return [next, ...prev].slice(0, 250);
        });
      } catch {
        // Ignora
      }
    });
    source.addEventListener('logs_cleared', () => {
      setLogs([]);
    });

    return () => {
      source.close();
    };
  }, [loadBootstrap]);

  // --- Handlers WhatsApp ---
  async function handleConnectQr(reset = false) {
    const res = await apiRequest<WhatsAppState & { error?: string }>('/api/whatsapp/connect-qr', {
      method: 'POST',
      body: JSON.stringify({ reset }),
    });
    if (!res.ok) {
      showToast('error', res.data.error || 'Erro ao iniciar conexão por QR Code.');
      return;
    }
    setWhatsapp(res.data);
  }

  async function handleConnectPhone(phone: string) {
    const res = await apiRequest<WhatsAppState & { error?: string }>(
      '/api/whatsapp/connect-phone',
      {
        method: 'POST',
        body: JSON.stringify({ phone }),
      }
    );
    if (!res.ok) {
      showToast('error', res.data.error || 'Erro ao solicitar código pelo número.');
      return;
    }
    setWhatsapp(res.data);
    showToast('info', 'Solicitando código de pareamento ao WhatsApp...');
  }

  async function handleReconnect() {
    const res = await apiRequest<WhatsAppState & { error?: string }>('/api/whatsapp/reconnect', {
      method: 'POST',
    });
    if (!res.ok) {
      showToast('error', res.data.error || 'Falha ao reconectar.');
      return;
    }
    setWhatsapp(res.data);
    showToast('info', 'Tentando restabelecer conexão com o WhatsApp...');
  }

  async function handleDisconnect(logout: boolean) {
    const res = await apiRequest<WhatsAppState & { error?: string }>('/api/whatsapp/disconnect', {
      method: 'POST',
      body: JSON.stringify({ logout }),
    });
    if (!res.ok) {
      showToast('error', res.data.error || 'Falha ao desconectar.');
      return;
    }
    setWhatsapp(res.data);
    showToast('info', logout ? 'Aparelho desvinculado.' : 'Conexão pausada.');
  }

  async function handleTestSend(phone: string, message: string): Promise<boolean> {
    const res = await apiRequest<DispatchOutcome & { error?: string }>('/api/whatsapp/test', {
      method: 'POST',
      body: JSON.stringify({ phone, message }),
    });
    if (!res.ok) {
      showToast('error', res.data.reason || res.data.error || 'Falha ao enviar teste.');
      return false;
    }
    showToast('success', 'Mensagem de teste enviada pelo WhatsApp!');
    return true;
  }

  async function handleUpdateSettings(patch: Partial<AppSettings>) {
    const res = await apiRequest<AppSettings & { error?: string }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      showToast('error', res.data.error || 'Erro ao salvar configurações.');
      return;
    }
    setSettings(res.data);
    showToast('success', 'Configurações salvas.');
  }

  // --- Handlers Pedidos ---
  async function handleSaveOrder(payload: {
    id?: string;
    code?: string;
    customerName: string;
    phone: string;
    items: string;
    address: string;
    eta: string;
    notes: string;
    statusId?: string;
    notifyEnabled: boolean;
    sendInitialMessage?: boolean;
  }): Promise<boolean> {
    if (payload.id) {
      const res = await apiRequest<OrderRecord & { error?: string }>(
        `/api/orders/${payload.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      );
      if (!res.ok) {
        showToast('error', res.data.error || 'Erro ao atualizar pedido.');
        return false;
      }
      setOrders((prev) => prev.map((o) => (o.id === res.data.id ? res.data : o)));
      showToast('success', `Pedido ${res.data.code} atualizado.`);
      return true;
    }

    const res = await apiRequest<{
      order?: OrderRecord;
      dispatch?: DispatchOutcome;
      error?: string;
    }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok || !res.data.order) {
      showToast('error', res.data.error || 'Erro ao cadastrar pedido.');
      return false;
    }
    const created = res.data.order;
    setOrders((prev) => (prev.some((o) => o.id === created.id) ? prev : [created, ...prev]));
    if (res.data.dispatch?.attempted) {
      if (res.data.dispatch.state === 'sent') {
        showToast('success', `Pedido ${created.code} criado e mensagem enviada no WhatsApp.`);
      } else {
        showToast(
          'error',
          `Pedido salvo, mas o envio falhou: ${res.data.dispatch.reason || 'verifique a conexão.'}`
        );
      }
    } else {
      showToast('success', `Pedido ${created.code} cadastrado.`);
    }
    return true;
  }

  async function handleChangeStatus(orderId: string, statusId: string) {
    const res = await apiRequest<{
      order?: OrderRecord;
      dispatch?: DispatchOutcome;
      error?: string;
    }>(`/api/orders/${orderId}/status`, {
      method: 'POST',
      body: JSON.stringify({ statusId }),
    });
    if (!res.ok || !res.data.order) {
      showToast('error', res.data.error || 'Não foi possível alterar o status.');
      return;
    }
    const updatedOrder = res.data.order;
    const st = statuses.find((s) => s.id === statusId);
    setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));

    const dispatch = res.data.dispatch;
    if (dispatch?.attempted) {
      if (dispatch.state === 'sent') {
        showToast(
          'success',
          `${updatedOrder.code} → ${st?.shortLabel || statusId}. Mensagem enviada para ${updatedOrder.customerName}!`
        );
      } else {
        showToast(
          'error',
          `Status alterado, mas o WhatsApp não enviou: ${dispatch.reason || 'desconectado.'}`
        );
      }
    } else {
      showToast(
        'info',
        `${updatedOrder.code} atualizado para "${st?.shortLabel || statusId}" (sem envio automático).`
      );
    }
  }

  async function handleToggleNotify(order: OrderRecord) {
    const res = await apiRequest<OrderRecord & { error?: string }>(`/api/orders/${order.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ notifyEnabled: !order.notifyEnabled }),
    });
    if (!res.ok) {
      showToast('error', res.data.error || 'Erro ao atualizar preferência.');
      return;
    }
    setOrders((prev) => prev.map((o) => (o.id === res.data.id ? res.data : o)));
    showToast(
      'info',
      res.data.notifyEnabled
        ? `Avisos automáticos reativados para ${res.data.customerName}.`
        : `Avisos silenciados para ${res.data.customerName}.`
    );
  }

  async function handleDeleteOrder(order: OrderRecord) {
    const res = await apiRequest<{ ok?: boolean; error?: string }>(`/api/orders/${order.id}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      showToast('error', res.data.error || 'Erro ao excluir pedido.');
      return;
    }
    setOrders((prev) => prev.filter((o) => o.id !== order.id));
    showToast('info', `Pedido ${order.code} removido.`);
  }

  async function handleSendQuickMessage(orderId: string, message: string): Promise<boolean> {
    const res = await apiRequest<DispatchOutcome & { error?: string }>(
      `/api/orders/${orderId}/send-message`,
      {
        method: 'POST',
        body: JSON.stringify({ message }),
      }
    );
    if (!res.ok) {
      showToast('error', res.data.reason || res.data.error || 'Não foi possível enviar.');
      return false;
    }
    showToast('success', 'Mensagem enviada pelo WhatsApp!');
    return true;
  }

  // --- Handlers Templates / Status ---
  async function handleUpdateStatusDef(
    id: string,
    patch: Partial<Pick<StatusDefinition, 'label' | 'shortLabel' | 'tone' | 'autoSend' | 'template'>>
  ): Promise<boolean> {
    const res = await apiRequest<StatusDefinition & { error?: string }>(`/api/statuses/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      showToast('error', res.data.error || 'Erro ao salvar botão.');
      return false;
    }
    setStatuses((prev) => prev.map((s) => (s.id === res.data.id ? res.data : s)));
    showToast('success', `Mensagem de "${res.data.shortLabel}" salva.`);
    return true;
  }

  async function handleCreateStatusDef(payload: {
    label: string;
    shortLabel: string;
    tone: StatusTone;
    autoSend: boolean;
    template: string;
  }): Promise<StatusDefinition | null> {
    const res = await apiRequest<StatusDefinition & { error?: string }>('/api/statuses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      showToast('error', res.data.error || 'Erro ao criar botão.');
      return null;
    }
    setStatuses((prev) => (prev.some((s) => s.id === res.data.id) ? prev : [...prev, res.data]));
    showToast('success', `Botão "${res.data.shortLabel}" criado.`);
    return res.data;
  }

  async function handleDeleteStatusDef(id: string): Promise<boolean> {
    const res = await apiRequest<{ ok?: boolean; error?: string }>(`/api/statuses/${id}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      showToast('error', res.data.error || 'Erro ao excluir botão.');
      return false;
    }
    setStatuses((prev) => prev.filter((s) => s.id !== id));
    showToast('info', 'Botão removido.');
    return true;
  }

  // --- Handlers Histórico ---
  async function handleRetryLog(logId: string) {
    const res = await apiRequest<{ ok?: boolean; error?: string }>(`/api/logs/${logId}/retry`, {
      method: 'POST',
    });
    if (!res.ok) {
      showToast('error', res.data.error || 'Erro ao reenviar mensagem.');
      return;
    }
    showToast('success', 'Mensagem reenviada com sucesso!');
  }

  async function handleClearLogs() {
    const res = await apiRequest<{ ok?: boolean }>('/api/logs', { method: 'DELETE' });
    if (res.ok) {
      setLogs([]);
      showToast('info', 'Histórico limpo.');
    }
  }

  const phaseMeta = getPhaseMeta(whatsapp.phase);
  const failedCount = logs.filter((l) => l.state === 'failed').length;

  const navItems: { id: ActiveTab; label: string; icon: typeof Package; badge?: number }[] = [
    { id: 'orders', label: 'Painel de envios', icon: Package },
    { id: 'connection', label: 'Conexão WhatsApp', icon: Smartphone },
    { id: 'templates', label: 'Mensagens automáticas', icon: MessageSquareText },
    { id: 'logs', label: 'Histórico', icon: History, badge: failedCount > 0 ? failedCount : undefined },
  ];

  const pageTitle: Record<ActiveTab, { title: string; subtitle: string }> = {
    orders: {
      title: 'Painel de envios',
      subtitle: 'Clique em uma etapa para atualizar o pedido e avisar o cliente automaticamente.',
    },
    connection: {
      title: 'Conexão WhatsApp',
      subtitle: 'Mantenha o WhatsApp conectado o tempo todo via QR Code ou código pelo número.',
    },
    templates: {
      title: 'Mensagens automáticas',
      subtitle: 'Personalize o texto disparado por cada botão e crie novas etapas de entrega.',
    },
    logs: {
      title: 'Histórico de envios',
      subtitle: 'Confira todas as mensagens enviadas e reenvie rapidamente se houver alguma falha.',
    },
  };

  return (
    <div className="min-h-screen flex bg-[#F6F7F6] text-[#141A16]">
      {/* Drawer mobile */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/35 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-[#E2E6E3] flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 flex items-center justify-between px-5 border-b border-[#ECEFED]">
          <button
            type="button"
            onClick={() => {
              setTab('orders');
              setMobileMenuOpen(false);
            }}
            className="flex items-center gap-2.5 text-left"
          >
            <svg
              width="28"
              height="28"
              viewBox="0 0 28 28"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect width="28" height="28" rx="8" fill="#128C4A" />
              <path
                d="M8.5 14.2L12.1 17.8L19.5 10.4"
                stroke="#FFFFFF"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="text-lg font-bold tracking-tight text-[#141A16] whitespace-nowrap">
              RotaZap
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="p-1.5 rounded-lg text-[#5C6660] hover:bg-[#F2F4F2] lg:hidden"
            aria-label="Fechar menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#EFF6F2] text-[#0E703B]'
                    : 'text-[#4B554F] hover:text-[#141A16] hover:bg-[#F5F7F5]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="font-mono text-xs text-red-700 tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Estado real da conexão no rodapé da barra lateral */}
        <div className="p-4 border-t border-[#ECEFED]">
          <button
            type="button"
            onClick={() => {
              setTab('connection');
              setMobileMenuOpen(false);
            }}
            className="w-full text-left rounded-lg px-3 py-2.5 bg-[#F6F7F6] hover:bg-[#ECEFED] transition-colors"
          >
            <div className="flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${phaseMeta.dotClass}`}
                aria-hidden="true"
              />
              <span className={`text-xs font-semibold ${phaseMeta.textClass} truncate`}>
                {phaseMeta.shortLabel}
              </span>
            </div>
            <p className="text-[11px] text-[#5C6660] mt-1 truncate">
              {whatsapp.phase === 'connected'
                ? 'Reconexão automática ativa'
                : 'Clique para conectar'}
            </p>
          </button>
        </div>
      </aside>

      {/* Conteúdo principal */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-[#E2E6E3] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="p-2 -ml-2 rounded-lg text-[#4B554F] hover:bg-[#F2F4F2] lg:hidden shrink-0"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold text-[#141A16] truncate">
              {pageTitle[tab].title}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setTab('connection')}
              className="hidden sm:inline-flex items-center gap-2 text-xs font-medium text-[#4B554F] hover:text-[#141A16] transition-colors whitespace-nowrap"
            >
              <span className={`w-2 h-2 rounded-full ${phaseMeta.dotClass}`} aria-hidden="true" />
              {phaseMeta.shortLabel}
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingOrder(null);
                setOrderModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-[#128C4A] hover:bg-[#0E703B] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Novo pedido
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <p className="text-sm text-[#5C6660] mb-5">{pageTitle[tab].subtitle}</p>

          {loading ? (
            <div className="rounded-xl bg-white border border-[#E2E6E3] p-6 space-y-4">
              <div className="h-5 w-48 bg-[#ECEFED] rounded animate-pulse" />
              <div className="h-14 w-full bg-[#F2F4F2] rounded animate-pulse" />
              <div className="h-14 w-full bg-[#F2F4F2] rounded animate-pulse" />
              <div className="h-14 w-full bg-[#F2F4F2] rounded animate-pulse" />
            </div>
          ) : loadError ? (
            <div className="rounded-xl bg-white border border-red-200 p-8 text-center">
              <p className="text-base font-semibold text-red-800">{loadError}</p>
              <button
                type="button"
                onClick={() => void loadBootstrap()}
                className="mt-4 px-4 py-2 text-sm font-medium text-white bg-[#141A16] rounded-lg hover:bg-[#242D28]"
              >
                Tentar novamente
              </button>
            </div>
          ) : tab === 'orders' ? (
            <OrdersView
              orders={orders}
              statuses={statuses}
              logs={logs}
              whatsapp={whatsapp}
              onChangeStatus={handleChangeStatus}
              onToggleNotify={handleToggleNotify}
              onOpenNewOrder={() => {
                setEditingOrder(null);
                setOrderModalOpen(true);
              }}
              onEditOrder={(order) => {
                setEditingOrder(order);
                setOrderModalOpen(true);
              }}
              onDeleteOrder={handleDeleteOrder}
              onOpenQuickMessage={(order) => setQuickMsgOrder(order)}
              onGoToConnection={() => setTab('connection')}
            />
          ) : tab === 'connection' ? (
            <ConnectionView
              whatsapp={whatsapp}
              settings={settings}
              onConnectQr={handleConnectQr}
              onConnectPhone={handleConnectPhone}
              onReconnect={handleReconnect}
              onDisconnect={handleDisconnect}
              onTestSend={handleTestSend}
              onUpdateSettings={handleUpdateSettings}
            />
          ) : tab === 'templates' ? (
            <TemplatesView
              statuses={statuses}
              settings={settings}
              sampleOrder={orders[0] || null}
              onUpdateStatus={handleUpdateStatusDef}
              onCreateStatus={handleCreateStatusDef}
              onDeleteStatus={handleDeleteStatusDef}
            />
          ) : (
            <LogsView
              logs={logs}
              whatsappConnected={whatsapp.phase === 'connected'}
              onRetry={handleRetryLog}
              onClearAll={handleClearLogs}
            />
          )}
        </main>
      </div>

      {/* Modais */}
      <OrderModal
        open={orderModalOpen}
        onClose={() => {
          setOrderModalOpen(false);
          setEditingOrder(null);
        }}
        statuses={statuses}
        editingOrder={editingOrder}
        whatsappConnected={whatsapp.phase === 'connected'}
        onSave={handleSaveOrder}
      />

      <QuickMessageModal
        order={quickMsgOrder}
        whatsappConnected={whatsapp.phase === 'connected'}
        onClose={() => setQuickMsgOrder(null)}
        onSend={handleSendQuickMessage}
      />

      {/* Toast discreto de retorno real */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-lg px-4 py-3 text-sm font-medium shadow-md border ${
            toast.kind === 'success'
              ? 'bg-[#128C4A] text-white border-[#0E703B]'
              : toast.kind === 'error'
                ? 'bg-red-700 text-white border-red-800'
                : 'bg-[#141A16] text-white border-[#141A16]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
