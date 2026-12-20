import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import type { DispatchOutcome, StatusTone } from './src/types.ts';
import {
  addLog,
  clearLogs,
  createOrder,
  createStatus,
  deleteOrder,
  deleteStatus,
  getStore,
  normalizePhoneDigits,
  renderTemplate,
  updateLog,
  updateOrder,
  updateSettings,
  updateStatus,
} from './server/store.ts';
import { whatsappManager } from './server/whatsapp.ts';

const PORT = Number(process.env.PORT) || 3000;
const app = express();

const allowedOrigins = (process.env.ALLOWED_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
  }
  next();
});

// SSE clients para atualização instantânea em todas as abas abertas
const sseClients = new Set<Response>();

function broadcast(event: string, data: unknown): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

whatsappManager.on('state', (state) => {
  broadcast('whatsapp', state);
});

// Keep-alive ping SSE a cada 25s
setInterval(() => {
  for (const res of sseClients) {
    try {
      res.write(': ping\n\n');
    } catch {
      sseClients.delete(res);
    }
  }
}, 25_000);

async function dispatchWhatsApp(params: {
  orderId: string | null;
  orderCode: string | null;
  customerName: string;
  phone: string;
  statusId: string | null;
  statusLabel: string;
  message: string;
  trigger: 'auto' | 'manual' | 'test';
}): Promise<DispatchOutcome> {
  const connected = whatsappManager.isConnected();
  if (!connected) {
    const log = addLog({
      orderId: params.orderId,
      orderCode: params.orderCode,
      customerName: params.customerName,
      phone: params.phone,
      statusId: params.statusId,
      statusLabel: params.statusLabel,
      message: params.message,
      trigger: params.trigger,
      state: 'failed',
      error: 'WhatsApp desconectado. Conecte via QR Code ou número para enviar.',
      whatsappMessageId: null,
    });
    if (params.orderId) {
      updateOrder(params.orderId, {
        lastMessageAt: log.createdAt,
        lastMessageState: 'failed',
      });
    }
    broadcast('log', log);
    return {
      attempted: true,
      state: 'failed',
      reason: log.error || 'WhatsApp desconectado.',
      log,
    };
  }

  try {
    const result = await whatsappManager.sendTextMessage(params.phone, params.message);
    const log = addLog({
      orderId: params.orderId,
      orderCode: params.orderCode,
      customerName: params.customerName,
      phone: params.phone,
      statusId: params.statusId,
      statusLabel: params.statusLabel,
      message: params.message,
      trigger: params.trigger,
      state: 'sent',
      error: null,
      whatsappMessageId: result.messageId,
    });
    if (params.orderId) {
      updateOrder(params.orderId, {
        lastMessageAt: log.createdAt,
        lastMessageState: 'sent',
      });
    }
    broadcast('log', log);
    return { attempted: true, state: 'sent', log };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Erro ao enviar mensagem pelo WhatsApp.';
    const log = addLog({
      orderId: params.orderId,
      orderCode: params.orderCode,
      customerName: params.customerName,
      phone: params.phone,
      statusId: params.statusId,
      statusLabel: params.statusLabel,
      message: params.message,
      trigger: params.trigger,
      state: 'failed',
      error: errMsg,
      whatsappMessageId: null,
    });
    if (params.orderId) {
      updateOrder(params.orderId, {
        lastMessageAt: log.createdAt,
        lastMessageState: 'failed',
      });
    }
    broadcast('log', log);
    return { attempted: true, state: 'failed', reason: errMsg, log };
  }
}

function getIdParam(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? raw[0] || '' : String(raw || '');
}

// --- Rotas da API ---

app.get('/api/bootstrap', (_req, res) => {
  const store = getStore();
  res.json({
    whatsapp: whatsappManager.getState(),
    statuses: store.statuses,
    orders: store.orders,
    logs: store.logs,
    settings: store.settings,
  });
});

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  sseClients.add(res);
  res.write(`event: whatsapp\ndata: ${JSON.stringify(whatsappManager.getState())}\n\n`);

  req.on('close', () => {
    sseClients.delete(res);
  });
});

app.get('/api/whatsapp/status', (_req, res) => {
  res.json(whatsappManager.getState());
});

app.post('/api/whatsapp/connect-qr', async (req, res) => {
  try {
    const reset = Boolean(req.body?.reset);
    const state = await whatsappManager.connectWithQr(reset);
    res.json(state);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro ao iniciar conexão via QR Code.',
    });
  }
});

app.post('/api/whatsapp/connect-phone', async (req, res) => {
  try {
    const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    if (!phone.trim()) {
      res.status(400).json({ error: 'Informe o número do WhatsApp com DDI e DDD.' });
      return;
    }
    const state = await whatsappManager.connectWithPhone(phone);
    res.json(state);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Erro ao gerar código de pareamento.',
    });
  }
});

app.post('/api/whatsapp/reconnect', async (_req, res) => {
  try {
    const state = await whatsappManager.reconnectNow();
    res.json(state);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro ao reconectar WhatsApp.',
    });
  }
});

app.post('/api/whatsapp/disconnect', async (req, res) => {
  try {
    const logout = Boolean(req.body?.logout);
    const state = await whatsappManager.disconnect(logout);
    res.json(state);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro ao desconectar WhatsApp.',
    });
  }
});

app.post('/api/whatsapp/test', async (req, res) => {
  const store = getStore();
  const phone = normalizePhoneDigits(
    typeof req.body?.phone === 'string' ? req.body.phone : '',
    store.settings.defaultCountryCode
  );
  const message =
    typeof req.body?.message === 'string' && req.body.message.trim()
      ? req.body.message.trim().slice(0, 1000)
      : `Mensagem de teste enviada pelo ${store.settings.businessName}. Seu WhatsApp está conectado e pronto para avisar clientes automaticamente!`;

  if (phone.length < 10) {
    res.status(400).json({ error: 'Informe um número válido com DDD para o teste.' });
    return;
  }

  const outcome = await dispatchWhatsApp({
    orderId: null,
    orderCode: null,
    customerName: 'Teste de envio',
    phone,
    statusId: null,
    statusLabel: 'Teste manual',
    message,
    trigger: 'test',
  });

  if (outcome.state === 'failed') {
    res.status(409).json(outcome);
    return;
  }
  res.json(outcome);
});

app.post('/api/whatsapp/send-direct', async (req, res) => {
  const store = getStore();
  const phone = normalizePhoneDigits(
    typeof req.body?.phone === 'string' ? req.body.phone : '',
    store.settings.defaultCountryCode
  );
  const message =
    typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 1000) : '';
  const customerName =
    typeof req.body?.customerName === 'string'
      ? req.body.customerName.trim().slice(0, 120)
      : 'Cliente';
  const orderCode =
    typeof req.body?.orderCode === 'string' && req.body.orderCode.trim()
      ? req.body.orderCode.trim().slice(0, 24)
      : null;
  const statusLabel =
    typeof req.body?.statusLabel === 'string' && req.body.statusLabel.trim()
      ? req.body.statusLabel.trim().slice(0, 60)
      : 'Automação';
  const trigger =
    req.body?.trigger === 'manual' || req.body?.trigger === 'test' ? req.body.trigger : 'auto';

  if (phone.length < 10) {
    res.status(400).json({ attempted: false, state: 'failed', reason: 'Número inválido.' });
    return;
  }
  if (!message) {
    res.status(400).json({ attempted: false, state: 'failed', reason: 'Mensagem vazia.' });
    return;
  }

  const outcome = await dispatchWhatsApp({
    orderId: null,
    orderCode,
    customerName,
    phone,
    statusId: null,
    statusLabel: `${statusLabel} · Nuvem`,
    message,
    trigger,
  });

  if (outcome.state === 'failed') {
    res.status(409).json(outcome);
    return;
  }
  res.json(outcome);
});

app.get('/api/orders', (_req, res) => {
  res.json(getStore().orders);
});

app.post('/api/orders', async (req, res) => {
  const customerName = typeof req.body?.customerName === 'string' ? req.body.customerName : '';
  const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
  const store = getStore();
  const digits = normalizePhoneDigits(phone, store.settings.defaultCountryCode);

  if (!customerName.trim()) {
    res.status(400).json({ error: 'Informe o nome do cliente.' });
    return;
  }
  if (digits.length < 10) {
    res.status(400).json({ error: 'Informe um número de WhatsApp válido com DDD.' });
    return;
  }

  const order = createOrder({
    customerName,
    phone: digits,
    items: typeof req.body?.items === 'string' ? req.body.items : '',
    address: typeof req.body?.address === 'string' ? req.body.address : '',
    eta: typeof req.body?.eta === 'string' ? req.body.eta : '',
    notes: typeof req.body?.notes === 'string' ? req.body.notes : '',
    code: typeof req.body?.code === 'string' ? req.body.code : undefined,
    statusId: typeof req.body?.statusId === 'string' ? req.body.statusId : undefined,
    notifyEnabled:
      typeof req.body?.notifyEnabled === 'boolean' ? req.body.notifyEnabled : true,
  });

  let dispatch: DispatchOutcome = { attempted: false, state: 'skipped' };
  const sendInitial = Boolean(req.body?.sendInitialMessage);
  if (sendInitial && order.notifyEnabled) {
    const status = store.statuses.find((s) => s.id === order.statusId);
    if (status && status.autoSend && status.template.trim()) {
      const text = renderTemplate(status.template, {
        order,
        statusLabel: status.label,
        businessName: store.settings.businessName,
      });
      dispatch = await dispatchWhatsApp({
        orderId: order.id,
        orderCode: order.code,
        customerName: order.customerName,
        phone: order.phone,
        statusId: status.id,
        statusLabel: status.label,
        message: text,
        trigger: 'auto',
      });
    }
  }

  const refreshed = getStore().orders.find((o) => o.id === order.id) || order;
  broadcast('orders', getStore().orders);
  res.status(201).json({ order: refreshed, dispatch });
});

app.patch('/api/orders/:id', (req, res) => {
  const id = getIdParam(req);
  const updated = updateOrder(id, {
    code: typeof req.body?.code === 'string' ? req.body.code : undefined,
    customerName:
      typeof req.body?.customerName === 'string' ? req.body.customerName : undefined,
    phone: typeof req.body?.phone === 'string' ? req.body.phone : undefined,
    items: typeof req.body?.items === 'string' ? req.body.items : undefined,
    address: typeof req.body?.address === 'string' ? req.body.address : undefined,
    eta: typeof req.body?.eta === 'string' ? req.body.eta : undefined,
    notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
    notifyEnabled:
      typeof req.body?.notifyEnabled === 'boolean' ? req.body.notifyEnabled : undefined,
  });
  if (!updated) {
    res.status(404).json({ error: 'Pedido não encontrado.' });
    return;
  }
  broadcast('orders', getStore().orders);
  res.json(updated);
});

app.delete('/api/orders/:id', (req, res) => {
  const ok = deleteOrder(getIdParam(req));
  if (!ok) {
    res.status(404).json({ error: 'Pedido não encontrado.' });
    return;
  }
  broadcast('orders', getStore().orders);
  res.json({ ok: true });
});

app.post('/api/orders/:id/status', async (req, res) => {
  const id = getIdParam(req);
  const statusId = typeof req.body?.statusId === 'string' ? req.body.statusId : '';
  const forceSkipMessage = Boolean(req.body?.skipMessage);
  const customMessage =
    typeof req.body?.customMessage === 'string' && req.body.customMessage.trim()
      ? req.body.customMessage.trim().slice(0, 1000)
      : null;

  const store = getStore();
  const order = store.orders.find((o) => o.id === id);
  if (!order) {
    res.status(404).json({ error: 'Pedido não encontrado.' });
    return;
  }
  const status = store.statuses.find((s) => s.id === statusId);
  if (!status) {
    res.status(400).json({ error: 'Status inválido.' });
    return;
  }

  updateOrder(id, { statusId: status.id });

  let dispatch: DispatchOutcome = {
    attempted: false,
    state: 'skipped',
    reason: !order.notifyEnabled
      ? 'Notificações automáticas desativadas para este pedido.'
      : !status.autoSend
        ? 'Envio automático desativado para este botão.'
        : undefined,
  };

  if (!forceSkipMessage && order.notifyEnabled && (status.autoSend || customMessage)) {
    const text =
      customMessage ||
      renderTemplate(status.template, {
        order: { ...order, statusId: status.id },
        statusLabel: status.label,
        businessName: store.settings.businessName,
      });

    if (text.trim()) {
      dispatch = await dispatchWhatsApp({
        orderId: order.id,
        orderCode: order.code,
        customerName: order.customerName,
        phone: order.phone,
        statusId: status.id,
        statusLabel: status.label,
        message: text,
        trigger: customMessage ? 'manual' : 'auto',
      });
    }
  }

  const latestOrder = getStore().orders.find((o) => o.id === id) || order;
  broadcast('orders', getStore().orders);
  res.json({ order: latestOrder, dispatch });
});

app.post('/api/orders/:id/send-message', async (req, res) => {
  const id = getIdParam(req);
  const store = getStore();
  const order = store.orders.find((o) => o.id === id);
  if (!order) {
    res.status(404).json({ error: 'Pedido não encontrado.' });
    return;
  }
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    res.status(400).json({ error: 'Digite a mensagem antes de enviar.' });
    return;
  }
  const status = store.statuses.find((s) => s.id === order.statusId);
  const outcome = await dispatchWhatsApp({
    orderId: order.id,
    orderCode: order.code,
    customerName: order.customerName,
    phone: order.phone,
    statusId: status?.id || null,
    statusLabel: status?.label || 'Mensagem manual',
    message: message.slice(0, 1000),
    trigger: 'manual',
  });
  broadcast('orders', getStore().orders);
  if (outcome.state === 'failed') {
    res.status(409).json(outcome);
    return;
  }
  res.json(outcome);
});

app.post('/api/statuses', (req, res) => {
  const label = typeof req.body?.label === 'string' ? req.body.label.trim() : '';
  const template = typeof req.body?.template === 'string' ? req.body.template.trim() : '';
  if (!label) {
    res.status(400).json({ error: 'Informe o nome do botão de status.' });
    return;
  }
  const status = createStatus({
    label,
    shortLabel: typeof req.body?.shortLabel === 'string' ? req.body.shortLabel : label,
    tone: req.body?.tone as StatusTone | undefined,
    autoSend: typeof req.body?.autoSend === 'boolean' ? req.body.autoSend : true,
    template:
      template ||
      `Olá, {nome}! Seu pedido {pedido} foi atualizado para: ${label}. — {empresa}`,
  });
  broadcast('statuses', getStore().statuses);
  res.status(201).json(status);
});

app.patch('/api/statuses/:id', (req, res) => {
  const updated = updateStatus(getIdParam(req), {
    label: typeof req.body?.label === 'string' ? req.body.label : undefined,
    shortLabel: typeof req.body?.shortLabel === 'string' ? req.body.shortLabel : undefined,
    tone: req.body?.tone as StatusTone | undefined,
    autoSend: typeof req.body?.autoSend === 'boolean' ? req.body.autoSend : undefined,
    template: typeof req.body?.template === 'string' ? req.body.template : undefined,
  });
  if (!updated) {
    res.status(404).json({ error: 'Status não encontrado.' });
    return;
  }
  broadcast('statuses', getStore().statuses);
  res.json(updated);
});

app.delete('/api/statuses/:id', (req, res) => {
  const result = deleteStatus(getIdParam(req));
  if (!result.ok) {
    res.status(400).json({ error: result.error || 'Não foi possível excluir o status.' });
    return;
  }
  broadcast('statuses', getStore().statuses);
  broadcast('orders', getStore().orders);
  res.json({ ok: true });
});

app.patch('/api/settings', (req, res) => {
  const updated = updateSettings({
    businessName:
      typeof req.body?.businessName === 'string' ? req.body.businessName : undefined,
    autoReconnect:
      typeof req.body?.autoReconnect === 'boolean' ? req.body.autoReconnect : undefined,
    autoStartSession:
      typeof req.body?.autoStartSession === 'boolean' ? req.body.autoStartSession : undefined,
    defaultCountryCode:
      typeof req.body?.defaultCountryCode === 'string'
        ? req.body.defaultCountryCode
        : undefined,
  });
  broadcast('settings', updated);
  res.json(updated);
});

app.post('/api/logs/:id/retry', async (req, res) => {
  const id = getIdParam(req);
  const store = getStore();
  const log = store.logs.find((l) => l.id === id);
  if (!log) {
    res.status(404).json({ error: 'Registro não encontrado.' });
    return;
  }
  if (!whatsappManager.isConnected()) {
    res.status(409).json({
      error: 'WhatsApp desconectado. Conecte primeiro para reenviar.',
    });
    return;
  }
  try {
    const result = await whatsappManager.sendTextMessage(log.phone, log.message);
    const updated = updateLog(id, {
      state: 'sent',
      error: null,
      whatsappMessageId: result.messageId,
    });
    if (log.orderId) {
      updateOrder(log.orderId, {
        lastMessageAt: new Date().toISOString(),
        lastMessageState: 'sent',
      });
      broadcast('orders', getStore().orders);
    }
    if (updated) broadcast('log', updated);
    res.json({ ok: true, log: updated });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Erro ao reenviar mensagem.';
    const updated = updateLog(id, {
      state: 'failed',
      error: errMsg,
    });
    if (updated) broadcast('log', updated);
    res.status(409).json({ error: errMsg, log: updated });
  }
});

app.delete('/api/logs', (_req, res) => {
  clearLogs();
  broadcast('logs_cleared', true);
  res.json({ ok: true });
});

async function startServer(): Promise<void> {
  // Evita que um erro esporádico de socket externo derrube o servidor
  process.on('unhandledRejection', (reason) => {
    console.error('[RotaZap] Rejeição não tratada:', reason);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[RotaZap] Servidor ativo em http://localhost:${PORT}`);
    void whatsappManager.bootstrapIfConfigured();
  });
}

void startServer();
