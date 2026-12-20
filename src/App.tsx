import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  Cloud,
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
import { auth, googleProvider } from './firebase.ts';
import {
  claimCloudDispatchJob,
  clearCloudDispatchHistory,
  deleteCloudOrder,
  deleteCloudStatusButton,
  enqueueCloudDispatch,
  ensureCloudWorkspace,
  finishCloudDispatchJob,
  jobToMessageLog,
  publishRelayStatus,
  retryCloudDispatchJob,
  saveCloudOrder,
  saveCloudStatusButton,
  subscribeDispatchQueue,
  subscribeOrders,
  subscribeStatuses,
  subscribeWorkspace,
  updateCloudOrderNotify,
  updateCloudOrderStatus,
  updateCloudSettings,
  type CloudDispatchJob,
  type CloudWorkspaceMeta,
} from './lib/cloudSync.ts';
import { apiRequest, getPhaseMeta, previewTemplate } from './lib/format.ts';
import {
  appendLocalLog,
  buildWhatsAppDeepLink,
  createLocalOrder,
  createLocalStatus,
  getSavedApiBaseUrl,
  loadLocalStore,
  normalizeDigits,
  saveApiBaseUrl,
  saveLocalStore,
  type LocalStoreData,
} from './lib/localStore.ts';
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
  actionHref?: string;
  actionLabel?: string;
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
  const [isStaticMode, setIsStaticMode] = useState(false);
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(() => getSavedApiBaseUrl());

  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudMeta, setCloudMeta] = useState<CloudWorkspaceMeta | null>(null);
  const [cloudJobs, setCloudJobs] = useState<CloudDispatchJob[]>([]);
  const processingJobIdsRef = useRef<Set<string>>(new Set());

  const [whatsapp, setWhatsapp] = useState<WhatsAppState>(DEFAULT_WHATSAPP);
  const [statuses, setStatuses] = useState<StatusDefinition[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [logs, setLogs] = useState<MessageLog[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<OrderRecord | null>(null);
  const [quickMsgOrder, setQuickMsgOrder] = useState<OrderRecord | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const isCloudActive = Boolean(cloudUser && cloudReady);

  const showToast = useCallback(
    (
      kind: ToastState['kind'],
      message: string,
      action?: { href: string; label: string }
    ) => {
      const id = Date.now();
      setToast({
        id,
        kind,
        message,
        actionHref: action?.href,
        actionLabel: action?.label,
      });
      setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
      }, action ? 9000 : 4500);
    },
    []
  );

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCloudUser(user);
      setAuthReady(true);
      if (!user) {
        setCloudReady(false);
        setCloudMeta(null);
        setCloudJobs([]);
      }
    });
    return unsub;
  }, []);

  const applyLocalStore = useCallback((store: LocalStoreData) => {
    setStatuses(store.statuses);
    setOrders(store.orders);
    setLogs(store.logs);
    setSettings(store.settings);
    setWhatsapp(DEFAULT_WHATSAPP);
  }, []);

  const updateLocalStore = useCallback(
    (updater: (current: LocalStoreData) => LocalStoreData): LocalStoreData => {
      const next = updater(loadLocalStore());
      saveLocalStore(next);
      setStatuses(next.statuses);
      setOrders(next.orders);
      setLogs(next.logs);
      setSettings(next.settings);
      return next;
    },
    []
  );

  const loadBootstrap = useCallback(
    async (overrideBase?: string) => {
      const base = overrideBase !== undefined ? overrideBase : apiBaseUrl;
      setLoading(true);
      try {
        const res = await apiRequest<BootstrapPayload & { error?: string }>(
          '/api/bootstrap',
          undefined,
          base
        );
        if (!res.ok || !res.data || !Array.isArray(res.data.statuses)) {
          throw new Error('backend-unavailable');
        }
        setIsStaticMode(false);
        setWhatsapp(res.data.whatsapp);
        setStatuses((prev) => (cloudUser ? prev : res.data.statuses));
        setOrders((prev) => (cloudUser ? prev : res.data.orders));
        setLogs((prev) => (cloudUser ? prev : res.data.logs));
        setSettings((prev) => (cloudUser ? prev : res.data.settings));
      } catch {
        setIsStaticMode(true);
        if (!cloudUser) {
          applyLocalStore(loadLocalStore());
        }
      } finally {
        setLoading(false);
      }
    },
    [apiBaseUrl, applyLocalStore, cloudUser]
  );

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  // Firestore real-time sync (orders, statuses, settings, dispatch_queue)
  const seedDataRef = useRef({ settings, statuses, orders });
  useEffect(() => {
    seedDataRef.current = { settings, statuses, orders };
  }, [settings, statuses, orders]);

  useEffect(() => {
    if (!authReady || !cloudUser) return;
    const uid = cloudUser.uid;
    let active = true;
    const unsubs: (() => void)[] = [];

    void (async () => {
      try {
        await ensureCloudWorkspace(
          uid,
          seedDataRef.current.settings,
          seedDataRef.current.statuses,
          seedDataRef.current.orders
        );
        if (!active) return;

        unsubs.push(
          subscribeWorkspace(uid, (meta) => {
            setCloudMeta(meta);
            setSettings({
              businessName: meta.businessName,
              defaultCountryCode: meta.defaultCountryCode,
              autoReconnect: meta.autoReconnect,
              autoStartSession: meta.autoStartSession,
            });
          })
        );
        unsubs.push(
          subscribeOrders(uid, (cloudOrders) => {
            setOrders(cloudOrders);
          })
        );
        unsubs.push(
          subscribeStatuses(uid, (cloudStatuses) => {
            setStatuses(cloudStatuses);
          })
        );
        unsubs.push(
          subscribeDispatchQueue(uid, (jobs) => {
            setCloudJobs(jobs);
            setLogs(jobs.map(jobToMessageLog));
          })
        );
        setCloudReady(true);
      } catch (err) {
        console.error('[RotaZap] Falha ao sincronizar nuvem:', err);
        showToast('error', 'Não foi possível ativar a sincronização em nuvem.');
      }
    })();

    return () => {
      active = false;
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, cloudUser, showToast]);

  // SSE stream do servidor local (WhatsApp QR / pairing / estado de conexão)
  useEffect(() => {
    if (isStaticMode) return;
    const eventsUrl = apiBaseUrl ? `${apiBaseUrl}/api/events` : '/api/events';
    const source = new EventSource(eventsUrl);
    source.addEventListener('whatsapp', (evt) => {
      try {
        const next = JSON.parse((evt as MessageEvent).data) as WhatsAppState;
        setWhatsapp(next);
      } catch {
        // Ignora
      }
    });
    source.addEventListener('orders', (evt) => {
      if (isCloudActive) return;
      try {
        const next = JSON.parse((evt as MessageEvent).data) as OrderRecord[];
        setOrders(next);
      } catch {
        // Ignora
      }
    });
    source.addEventListener('statuses', (evt) => {
      if (isCloudActive) return;
      try {
        const next = JSON.parse((evt as MessageEvent).data) as StatusDefinition[];
        setStatuses(next);
      } catch {
        // Ignora
      }
    });
    source.addEventListener('settings', (evt) => {
      if (isCloudActive) return;
      try {
        const next = JSON.parse((evt as MessageEvent).data) as AppSettings;
        setSettings(next);
      } catch {
        // Ignora
      }
    });
    source.addEventListener('log', (evt) => {
      if (isCloudActive) return;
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
      if (!isCloudActive) setLogs([]);
    });

    return () => {
      source.close();
    };
  }, [apiBaseUrl, isCloudActive, isStaticMode]);

  // Publica na nuvem se ESTE dispositivo está atuando como ponte do WhatsApp
  useEffect(() => {
    if (!isCloudActive || !cloudUser || isStaticMode) return;
    const connected = whatsapp.phase === 'connected';
    void publishRelayStatus(
      cloudUser.uid,
      connected,
      whatsapp.connectedPhone,
      whatsapp.connectedName
    ).catch(() => {});
  }, [
    cloudUser,
    isCloudActive,
    isStaticMode,
    whatsapp.connectedName,
    whatsapp.connectedPhone,
    whatsapp.phase,
  ]);

  // CONSUMIDOR DA FILA: se este navegador tem o WhatsApp conectado, envia automaticamente
  // qualquer mudança de botão vinda do GitHub Pages, celular ou outro computador!
  useEffect(() => {
    if (!isCloudActive || !cloudUser || isStaticMode || whatsapp.phase !== 'connected') {
      return;
    }
    const pendingJobs = cloudJobs.filter(
      (j) => j.state === 'pending' && !processingJobIdsRef.current.has(j.id)
    );
    if (pendingJobs.length === 0) return;

    const uid = cloudUser.uid;
    pendingJobs.forEach((job) => {
      processingJobIdsRef.current.add(job.id);
      void (async () => {
        try {
          await claimCloudDispatchJob(uid, job.id);
          const res = await apiRequest<DispatchOutcome & { error?: string }>(
            '/api/whatsapp/send-direct',
            {
              method: 'POST',
              body: JSON.stringify({
                phone: job.phone,
                message: job.message,
                customerName: job.customerName,
                orderCode: job.orderCode || undefined,
                statusLabel: job.statusLabel,
                trigger: job.trigger,
              }),
            },
            apiBaseUrl
          );
          if (res.ok && res.data.state === 'sent') {
            await finishCloudDispatchJob(
              uid,
              job.id,
              {
                state: 'sent',
                whatsappMessageId: res.data.log?.whatsappMessageId || null,
              },
              job.orderId || undefined
            );
            showToast(
              'success',
              `Automação enviada para ${job.customerName}${job.origin ? ` (acionada via ${job.origin})` : ''}!`
            );
          } else {
            await finishCloudDispatchJob(
              uid,
              job.id,
              {
                state: 'failed',
                error: res.data.reason || res.data.error || 'Falha ao enviar pelo WhatsApp.',
              },
              job.orderId || undefined
            );
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Erro ao processar fila.';
          await finishCloudDispatchJob(
            uid,
            job.id,
            { state: 'failed', error: msg },
            job.orderId || undefined
          ).catch(() => {});
        } finally {
          processingJobIdsRef.current.delete(job.id);
        }
      })();
    });
  }, [apiBaseUrl, cloudJobs, cloudUser, isCloudActive, isStaticMode, showToast, whatsapp.phase]);

  async function handleSignInCloud() {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('success', 'Conta Google conectada! Sincronizando todos os sites...');
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'este domínio';
        showToast(
          'error',
          `Autorize o domínio "${host}" no Firebase (Authentication → Settings → Authorized domains).`
        );
        return;
      }
      if (code === 'auth/popup-blocked') {
        showToast('error', 'Pop-up de login bloqueado pelo navegador. Permita pop-ups e tente novamente.');
        return;
      }
      if (code === 'auth/popup-closed-by-user') {
        return;
      }
      const msg = err instanceof Error ? err.message : 'Não foi possível entrar com Google.';
      showToast('error', msg);
    }
  }

  async function handleSignOutCloud() {
    await signOut(auth);
    showToast('info', 'Sincronização em nuvem desconectada.');
    if (isStaticMode) {
      applyLocalStore(loadLocalStore());
    } else {
      void loadBootstrap();
    }
  }

  async function handleSwitchCloudAccount() {
    await signOut(auth);
    await handleSignInCloud();
  }

  async function handleSaveApiBaseUrl(rawUrl: string) {
    const clean = saveApiBaseUrl(rawUrl);
    setApiBaseUrl(clean);
    await loadBootstrap(clean);
    if (!clean) {
      showToast('info', 'Endereço do servidor removido.');
    }
  }

  // --- Handlers WhatsApp ---
  async function handleConnectQr(reset = false) {
    if (isStaticMode) {
      showToast(
        'info',
        'Use o botão "Entrar com Google e sincronizar" ao lado para enviar através do WhatsApp conectado em outro aparelho.'
      );
      return;
    }
    const res = await apiRequest<WhatsAppState & { error?: string }>(
      '/api/whatsapp/connect-qr',
      { method: 'POST', body: JSON.stringify({ reset }) },
      apiBaseUrl
    );
    if (!res.ok) {
      showToast('error', res.data.error || 'Erro ao iniciar conexão por QR Code.');
      return;
    }
    setWhatsapp(res.data);
  }

  async function handleConnectPhone(phone: string) {
    if (isStaticMode) {
      showToast(
        'info',
        'Use o botão "Entrar com Google e sincronizar" ao lado para enviar através do WhatsApp conectado em outro aparelho.'
      );
      return;
    }
    const res = await apiRequest<WhatsAppState & { error?: string }>(
      '/api/whatsapp/connect-phone',
      { method: 'POST', body: JSON.stringify({ phone }) },
      apiBaseUrl
    );
    if (!res.ok) {
      showToast('error', res.data.error || 'Erro ao solicitar código pelo número.');
      return;
    }
    setWhatsapp(res.data);
    showToast('info', 'Solicitando código de pareamento ao WhatsApp...');
  }

  async function handleReconnect() {
    if (isStaticMode) return;
    const res = await apiRequest<WhatsAppState & { error?: string }>(
      '/api/whatsapp/reconnect',
      { method: 'POST' },
      apiBaseUrl
    );
    if (!res.ok) {
      showToast('error', res.data.error || 'Falha ao reconectar.');
      return;
    }
    setWhatsapp(res.data);
  }

  async function handleDisconnect(logout: boolean) {
    if (isStaticMode) return;
    const res = await apiRequest<WhatsAppState & { error?: string }>(
      '/api/whatsapp/disconnect',
      { method: 'POST', body: JSON.stringify({ logout }) },
      apiBaseUrl
    );
    if (!res.ok) {
      showToast('error', res.data.error || 'Falha ao desconectar.');
      return;
    }
    setWhatsapp(res.data);
    showToast('info', logout ? 'Aparelho desvinculado.' : 'Conexão pausada.');
  }

  async function handleTestSend(phone: string, message: string): Promise<boolean> {
    if (isCloudActive && cloudUser) {
      await enqueueCloudDispatch(
        cloudUser.uid,
        {
          customerName: 'Teste de envio',
          phone,
          statusLabel: 'Teste manual',
          message,
          trigger: 'test',
        },
        settings.defaultCountryCode
      );
      showToast(
        'success',
        cloudMeta?.relayConnected || whatsapp.phase === 'connected'
          ? 'Teste enviado pela fila em nuvem!'
          : 'Teste na fila — será enviado assim que o WhatsApp ponte conectar.'
      );
      return true;
    }
    if (isStaticMode) {
      const link = buildWhatsAppDeepLink(phone, message, settings.defaultCountryCode);
      showToast('info', 'Modo navegador ativo.', { href: link, label: 'Abrir no WhatsApp' });
      return true;
    }
    const res = await apiRequest<DispatchOutcome & { error?: string }>(
      '/api/whatsapp/test',
      { method: 'POST', body: JSON.stringify({ phone, message }) },
      apiBaseUrl
    );
    if (!res.ok) {
      showToast('error', res.data.reason || res.data.error || 'Falha ao enviar teste.');
      return false;
    }
    showToast('success', 'Mensagem de teste enviada pelo WhatsApp!');
    return true;
  }

  async function handleUpdateSettings(patch: Partial<AppSettings>) {
    if (isCloudActive && cloudUser) {
      await updateCloudSettings(cloudUser.uid, patch);
      showToast('success', 'Configurações sincronizadas na nuvem.');
      return;
    }
    if (isStaticMode) {
      updateLocalStore((store) => ({
        ...store,
        settings: { ...store.settings, ...patch },
      }));
      showToast('success', 'Configurações salvas neste navegador.');
      return;
    }
    const res = await apiRequest<AppSettings & { error?: string }>(
      '/api/settings',
      { method: 'PATCH', body: JSON.stringify(patch) },
      apiBaseUrl
    );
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
    if (isCloudActive && cloudUser) {
      const orderId = await saveCloudOrder(cloudUser.uid, payload, settings.defaultCountryCode);
      if (!payload.id && payload.sendInitialMessage && payload.notifyEnabled) {
        const st = statuses.find((s) => s.id === (payload.statusId || statuses[0]?.id));
        if (st && st.autoSend && st.template.trim()) {
          const text = previewTemplate(st.template, st.label, settings.businessName, {
            code: payload.code || '#000',
            customerName: payload.customerName,
            items: payload.items,
            address: payload.address,
            eta: payload.eta,
          });
          await enqueueCloudDispatch(
            cloudUser.uid,
            {
              orderId,
              orderCode: payload.code || '',
              customerName: payload.customerName,
              phone: payload.phone,
              statusId: st.id,
              statusLabel: st.label,
              message: text,
              trigger: 'auto',
            },
            settings.defaultCountryCode
          );
        }
      }
      showToast('success', payload.id ? 'Pedido atualizado em todos os sites.' : 'Pedido salvo e sincronizado.');
      return true;
    }

    if (isStaticMode) {
      if (payload.id) {
        updateLocalStore((store) => ({
          ...store,
          orders: store.orders.map((o) =>
            o.id === payload.id
              ? {
                  ...o,
                  code: payload.code || o.code,
                  customerName: payload.customerName,
                  phone: normalizeDigits(payload.phone, store.settings.defaultCountryCode),
                  items: payload.items,
                  address: payload.address,
                  eta: payload.eta,
                  notes: payload.notes,
                  notifyEnabled: payload.notifyEnabled,
                  updatedAt: new Date().toISOString(),
                }
              : o
          ),
        }));
        showToast('success', 'Pedido atualizado neste navegador.');
        return true;
      }
      const { order } = createLocalOrder(loadLocalStore(), payload);
      applyLocalStore(loadLocalStore());
      showToast('success', `Pedido ${order.code} cadastrado neste navegador.`);
      return true;
    }

    if (payload.id) {
      const res = await apiRequest<OrderRecord & { error?: string }>(
        `/api/orders/${payload.id}`,
        { method: 'PATCH', body: JSON.stringify(payload) },
        apiBaseUrl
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
    }>('/api/orders', { method: 'POST', body: JSON.stringify(payload) }, apiBaseUrl);
    if (!res.ok || !res.data.order) {
      showToast('error', res.data.error || 'Erro ao cadastrar pedido.');
      return false;
    }
    const created = res.data.order;
    setOrders((prev) => (prev.some((o) => o.id === created.id) ? prev : [created, ...prev]));
    showToast('success', `Pedido ${created.code} cadastrado.`);
    return true;
  }

  async function handleChangeStatus(orderId: string, statusId: string) {
    if (isCloudActive && cloudUser) {
      const order = orders.find((o) => o.id === orderId);
      const st = statuses.find((s) => s.id === statusId);
      if (!order || !st) return;

      const shouldSend = order.notifyEnabled && st.autoSend && st.template.trim().length > 0;
      await updateCloudOrderStatus(
        cloudUser.uid,
        orderId,
        statusId,
        shouldSend ? 'queued' : order.lastMessageState || 'none'
      );

      if (shouldSend) {
        const text = previewTemplate(st.template, st.label, settings.businessName, {
          ...order,
          statusId: st.id,
        });
        await enqueueCloudDispatch(
          cloudUser.uid,
          {
            orderId: order.id,
            orderCode: order.code,
            customerName: order.customerName,
            phone: order.phone,
            statusId: st.id,
            statusLabel: st.label,
            message: text,
            trigger: 'auto',
          },
          settings.defaultCountryCode
        );
        const relayOnline = whatsapp.phase === 'connected' || Boolean(cloudMeta?.relayConnected);
        showToast(
          relayOnline ? 'success' : 'info',
          relayOnline
            ? `${order.code} → ${st.shortLabel}. Enviando pelo WhatsApp vinculado!`
            : `${order.code} → ${st.shortLabel}. Na fila aguardando o WhatsApp conectado.`
        );
      } else {
        showToast('info', `${order.code} atualizado para "${st.shortLabel}" em todos os sites.`);
      }
      return;
    }

    if (isStaticMode) {
      const store = loadLocalStore();
      const order = store.orders.find((o) => o.id === orderId);
      const st = store.statuses.find((s) => s.id === statusId);
      if (!order || !st) return;

      const updatedOrder: OrderRecord = {
        ...order,
        statusId: st.id,
        updatedAt: new Date().toISOString(),
      };
      const text = previewTemplate(st.template, st.label, store.settings.businessName, updatedOrder);
      const updatedStore: LocalStoreData = {
        ...store,
        orders: store.orders.map((o) => (o.id === orderId ? updatedOrder : o)),
      };

      if (order.notifyEnabled && st.autoSend && text.trim()) {
        const logged = appendLocalLog(updatedStore, {
          orderId: updatedOrder.id,
          orderCode: updatedOrder.code,
          customerName: updatedOrder.customerName,
          phone: updatedOrder.phone,
          statusId: st.id,
          statusLabel: st.label,
          message: text,
          trigger: 'auto',
          state: 'queued',
          error: 'Modo navegador: entre com Google para disparar pelo WhatsApp conectado.',
          whatsappMessageId: null,
        });
        applyLocalStore(logged.store);
        const link = buildWhatsAppDeepLink(
          updatedOrder.phone,
          text,
          store.settings.defaultCountryCode
        );
        showToast(
          'info',
          `${updatedOrder.code} → ${st.shortLabel}. Toque ao lado para enviar no WhatsApp.`,
          { href: link, label: 'Abrir no WhatsApp' }
        );
      } else {
        saveLocalStore(updatedStore);
        applyLocalStore(updatedStore);
        showToast('info', `${updatedOrder.code} atualizado para "${st.shortLabel}".`);
      }
      return;
    }

    const res = await apiRequest<{
      order?: OrderRecord;
      dispatch?: DispatchOutcome;
      error?: string;
    }>(
      `/api/orders/${orderId}/status`,
      { method: 'POST', body: JSON.stringify({ statusId }) },
      apiBaseUrl
    );
    if (!res.ok || !res.data.order) {
      showToast('error', res.data.error || 'Não foi possível alterar o status.');
      return;
    }
    const updatedOrder = res.data.order;
    const st = statuses.find((s) => s.id === statusId);
    setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
    const dispatch = res.data.dispatch;
    if (dispatch?.attempted) {
      showToast(
        dispatch.state === 'sent' ? 'success' : 'error',
        dispatch.state === 'sent'
          ? `${updatedOrder.code} → ${st?.shortLabel || statusId}. Mensagem enviada para ${updatedOrder.customerName}!`
          : `Status alterado, mas o WhatsApp não enviou: ${dispatch.reason || 'desconectado.'}`
      );
    } else {
      showToast('info', `${updatedOrder.code} atualizado para "${st?.shortLabel || statusId}".`);
    }
  }

  async function handleToggleNotify(order: OrderRecord) {
    if (isCloudActive && cloudUser) {
      await updateCloudOrderNotify(cloudUser.uid, order.id, !order.notifyEnabled);
      showToast(
        'info',
        !order.notifyEnabled
          ? `Avisos reativados para ${order.customerName}.`
          : `Avisos silenciados para ${order.customerName}.`
      );
      return;
    }
    if (isStaticMode) {
      updateLocalStore((store) => ({
        ...store,
        orders: store.orders.map((o) =>
          o.id === order.id ? { ...o, notifyEnabled: !o.notifyEnabled } : o
        ),
      }));
      return;
    }
    const res = await apiRequest<OrderRecord & { error?: string }>(
      `/api/orders/${order.id}`,
      { method: 'PATCH', body: JSON.stringify({ notifyEnabled: !order.notifyEnabled }) },
      apiBaseUrl
    );
    if (res.ok) {
      setOrders((prev) => prev.map((o) => (o.id === res.data.id ? res.data : o)));
    }
  }

  async function handleDeleteOrder(order: OrderRecord) {
    if (isCloudActive && cloudUser) {
      await deleteCloudOrder(cloudUser.uid, order.id);
      showToast('info', `Pedido ${order.code} removido de todos os sites.`);
      return;
    }
    if (isStaticMode) {
      updateLocalStore((store) => ({
        ...store,
        orders: store.orders.filter((o) => o.id !== order.id),
      }));
      showToast('info', `Pedido ${order.code} removido.`);
      return;
    }
    const res = await apiRequest<{ ok?: boolean }>(
      `/api/orders/${order.id}`,
      { method: 'DELETE' },
      apiBaseUrl
    );
    if (res.ok) {
      setOrders((prev) => prev.filter((o) => o.id !== order.id));
      showToast('info', `Pedido ${order.code} removido.`);
    }
  }

  async function handleSendQuickMessage(orderId: string, message: string): Promise<boolean> {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return false;
    if (isCloudActive && cloudUser) {
      await enqueueCloudDispatch(
        cloudUser.uid,
        {
          orderId: order.id,
          orderCode: order.code,
          customerName: order.customerName,
          phone: order.phone,
          statusLabel: 'Mensagem manual',
          message,
          trigger: 'manual',
        },
        settings.defaultCountryCode
      );
      showToast('success', 'Mensagem enviada para a fila do WhatsApp conectado!');
      return true;
    }
    if (isStaticMode) {
      const link = buildWhatsAppDeepLink(order.phone, message, settings.defaultCountryCode);
      showToast('info', 'Mensagem pronta para envio.', { href: link, label: 'Abrir no WhatsApp' });
      return true;
    }
    const res = await apiRequest<DispatchOutcome & { error?: string }>(
      `/api/orders/${orderId}/send-message`,
      { method: 'POST', body: JSON.stringify({ message }) },
      apiBaseUrl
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
    if (isCloudActive && cloudUser) {
      const current = statuses.find((s) => s.id === id);
      if (!current) return false;
      await saveCloudStatusButton(cloudUser.uid, id, {
        label: patch.label ?? current.label,
        shortLabel: patch.shortLabel ?? current.shortLabel,
        tone: patch.tone ?? current.tone,
        autoSend: patch.autoSend ?? current.autoSend,
        template: patch.template ?? current.template,
        sortOrder: current.sortOrder,
        isDefault: Boolean(current.isDefault),
      });
      showToast('success', 'Mensagem sincronizada em todos os sites.');
      return true;
    }
    if (isStaticMode) {
      updateLocalStore((store) => ({
        ...store,
        statuses: store.statuses.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      }));
      showToast('success', 'Mensagem salva neste navegador.');
      return true;
    }
    const res = await apiRequest<StatusDefinition & { error?: string }>(
      `/api/statuses/${id}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      apiBaseUrl
    );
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
    if (isCloudActive && cloudUser) {
      const id = await saveCloudStatusButton(cloudUser.uid, null, {
        ...payload,
        sortOrder: statuses.length,
        isDefault: false,
      });
      showToast('success', `Botão "${payload.shortLabel}" sincronizado em todos os sites.`);
      return { id, ...payload, sortOrder: statuses.length, isDefault: false };
    }
    if (isStaticMode) {
      const { store, status } = createLocalStatus(loadLocalStore(), payload);
      applyLocalStore(store);
      showToast('success', `Botão "${status.shortLabel}" criado.`);
      return status;
    }
    const res = await apiRequest<StatusDefinition & { error?: string }>(
      '/api/statuses',
      { method: 'POST', body: JSON.stringify(payload) },
      apiBaseUrl
    );
    if (!res.ok) {
      showToast('error', res.data.error || 'Erro ao criar botão.');
      return null;
    }
    setStatuses((prev) => (prev.some((s) => s.id === res.data.id) ? prev : [...prev, res.data]));
    return res.data;
  }

  async function handleDeleteStatusDef(id: string): Promise<boolean> {
    if (isCloudActive && cloudUser) {
      await deleteCloudStatusButton(cloudUser.uid, id);
      showToast('info', 'Botão removido.');
      return true;
    }
    if (isStaticMode) {
      updateLocalStore((store) => {
        if (store.statuses.length <= 2) return store;
        const remaining = store.statuses.filter((s) => s.id !== id);
        return { ...store, statuses: remaining };
      });
      showToast('info', 'Botão removido.');
      return true;
    }
    const res = await apiRequest<{ ok?: boolean }>(
      `/api/statuses/${id}`,
      { method: 'DELETE' },
      apiBaseUrl
    );
    if (!res.ok) return false;
    setStatuses((prev) => prev.filter((s) => s.id !== id));
    return true;
  }

  // --- Handlers Histórico ---
  async function handleRetryLog(logId: string) {
    if (isCloudActive && cloudUser) {
      await retryCloudDispatchJob(cloudUser.uid, logId);
      showToast('info', 'Mensagem recolocada na fila de envio.');
      return;
    }
    if (isStaticMode) {
      const log = logs.find((l) => l.id === logId);
      if (!log) return;
      const link = buildWhatsAppDeepLink(log.phone, log.message, settings.defaultCountryCode);
      showToast('info', 'Envio manual pelo WhatsApp.', { href: link, label: 'Abrir no WhatsApp' });
      return;
    }
    const res = await apiRequest<{ ok?: boolean; error?: string }>(
      `/api/logs/${logId}/retry`,
      { method: 'POST' },
      apiBaseUrl
    );
    if (!res.ok) {
      showToast('error', res.data.error || 'Erro ao reenviar mensagem.');
      return;
    }
    showToast('success', 'Mensagem reenviada com sucesso!');
  }

  async function handleClearLogs() {
    if (isCloudActive && cloudUser) {
      await clearCloudDispatchHistory(cloudUser.uid);
      showToast('info', 'Histórico limpo na nuvem.');
      return;
    }
    if (isStaticMode) {
      updateLocalStore((store) => ({ ...store, logs: [] }));
      showToast('info', 'Histórico limpo.');
      return;
    }
    const res = await apiRequest<{ ok?: boolean }>('/api/logs', { method: 'DELETE' }, apiBaseUrl);
    if (res.ok) {
      setLogs([]);
      showToast('info', 'Histórico limpo.');
    }
  }

  const effectiveWhatsAppConnected =
    whatsapp.phase === 'connected' || Boolean(isCloudActive && cloudMeta?.relayConnected);

  const effectiveWhatsAppState: WhatsAppState =
    effectiveWhatsAppConnected && whatsapp.phase !== 'connected'
      ? {
          ...whatsapp,
          phase: 'connected',
          connectedPhone: cloudMeta?.relayPhone || null,
          connectedName: cloudMeta?.relayName || 'WhatsApp ponte',
        }
      : whatsapp;

  const phaseMeta = getPhaseMeta(effectiveWhatsAppState.phase);
  const failedCount = logs.filter((l) => l.state === 'failed').length;

  const navItems: { id: ActiveTab; label: string; icon: typeof Package; badge?: number }[] = [
    { id: 'orders', label: 'Painel de envios', icon: Package },
    { id: 'connection', label: 'Conexão WhatsApp', icon: Smartphone },
    { id: 'templates', label: 'Mensagens automáticas', icon: MessageSquareText },
    {
      id: 'logs',
      label: 'Histórico',
      icon: History,
      badge: failedCount > 0 ? failedCount : undefined,
    },
  ];

  const pageTitle: Record<ActiveTab, { title: string; subtitle: string }> = {
    orders: {
      title: 'Painel de envios',
      subtitle: 'Clique em uma etapa para atualizar o pedido e avisar o cliente automaticamente.',
    },
    connection: {
      title: 'Conexão WhatsApp',
      subtitle: 'Conecte o WhatsApp via QR Code ou número e sincronize todos os sites pela nuvem.',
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
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/35 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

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

        <div className="p-4 border-t border-[#ECEFED] space-y-2.5">
          {cloudUser ? (
            <div className="rounded-lg px-3 py-2.5 bg-[#F2F7F4] space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-medium text-[#0E703B]">
                <Cloud className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Nuvem ativa</span>
              </div>
              <p className="text-[11px] text-[#5C6660] truncate">{cloudUser.email}</p>
              <div className="flex items-center gap-3 pt-0.5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => void handleSwitchCloudAccount()}
                  className="text-[#0E703B] hover:underline whitespace-nowrap"
                >
                  Trocar conta
                </button>
                <span className="text-[#B8C1BB]" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => void handleSignOutCloud()}
                  className="text-[#5C6660] hover:text-red-700 whitespace-nowrap"
                >
                  Sair
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleSignInCloud()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#0E703B] bg-[#EFF6F2] hover:bg-[#E2EFE8] transition-colors"
            >
              <Cloud className="w-3.5 h-3.5" />
              Sincronizar sites
            </button>
          )}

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
                {effectiveWhatsAppConnected
                  ? 'Conectado'
                  : isStaticMode
                    ? 'Modo navegador'
                    : phaseMeta.shortLabel}
              </span>
            </div>
            <p className="text-[11px] text-[#5C6660] mt-1 truncate">
              {effectiveWhatsAppConnected
                ? isCloudActive
                  ? 'Sincronizado com outros sites'
                  : 'Reconexão automática ativa'
                : 'Clique para conectar'}
            </p>
          </button>
        </div>
      </aside>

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
          ) : tab === 'orders' ? (
            <OrdersView
              orders={orders}
              statuses={statuses}
              logs={logs}
              whatsapp={effectiveWhatsAppState}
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
              isStaticMode={isStaticMode}
              apiBaseUrl={apiBaseUrl}
              cloudUserEmail={cloudUser?.email || null}
              cloudRelayConnected={Boolean(cloudMeta?.relayConnected || whatsapp.phase === 'connected')}
              cloudRelayPhone={cloudMeta?.relayPhone || whatsapp.connectedPhone || ''}
              onSignInCloud={handleSignInCloud}
              onSignOutCloud={handleSignOutCloud}
              onSaveApiBaseUrl={handleSaveApiBaseUrl}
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
              whatsappConnected={effectiveWhatsAppConnected || isStaticMode}
              onRetry={handleRetryLog}
              onClearAll={handleClearLogs}
            />
          )}
        </main>
      </div>

      <OrderModal
        open={orderModalOpen}
        onClose={() => {
          setOrderModalOpen(false);
          setEditingOrder(null);
        }}
        statuses={statuses}
        editingOrder={editingOrder}
        whatsappConnected={effectiveWhatsAppConnected}
        onSave={handleSaveOrder}
      />

      <QuickMessageModal
        order={quickMsgOrder}
        whatsappConnected={effectiveWhatsAppConnected || isStaticMode}
        onClose={() => setQuickMsgOrder(null)}
        onSend={handleSendQuickMessage}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 left-5 sm:left-auto z-50 sm:max-w-md rounded-lg px-4 py-3 text-sm font-medium shadow-md border flex flex-wrap items-center justify-between gap-3 ${
            toast.kind === 'success'
              ? 'bg-[#128C4A] text-white border-[#0E703B]'
              : toast.kind === 'error'
                ? 'bg-red-700 text-white border-red-800'
                : 'bg-[#141A16] text-white border-[#141A16]'
          }`}
        >
          <span>{toast.message}</span>
          {toast.actionHref && toast.actionLabel && (
            <a
              href={toast.actionHref}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 text-xs font-semibold bg-white text-[#141A16] rounded-md hover:bg-[#F2F4F2] whitespace-nowrap shrink-0"
            >
              {toast.actionLabel}
            </a>
          )}
        </div>
      )}
    </div>
  );
}
