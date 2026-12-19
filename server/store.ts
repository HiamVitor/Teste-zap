import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  MessageLog,
  OrderRecord,
  StatusDefinition,
  StatusTone,
} from '../src/types.ts';

export interface StoreSchema {
  settings: AppSettings;
  statuses: StatusDefinition[];
  orders: OrderRecord[];
  logs: MessageLog[];
  nextOrderSeq: number;
}

const DATA_ROOT = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.resolve(DATA_ROOT, 'store.json');
const MAX_LOGS = 250;

export function getDataRoot(): string {
  if (!fs.existsSync(DATA_ROOT)) {
    fs.mkdirSync(DATA_ROOT, { recursive: true });
  }
  return DATA_ROOT;
}

export function normalizePhoneDigits(raw: string, defaultCountryCode = '55'): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  const cc = String(defaultCountryCode || '55').replace(/\D/g, '') || '55';
  if (digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) {
    return `${cc}${digits}`;
  }
  return digits;
}

export function formatPhoneDisplay(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('55') && digits.length === 13) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
  }
  if (digits.startsWith('55') && digits.length === 12) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 8)}-${digits.slice(8)}`;
  }
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return digits ? `+${digits}` : '';
}

export function renderTemplate(
  template: string,
  context: {
    order?: OrderRecord | null;
    statusLabel: string;
    businessName: string;
  }
): string {
  const now = new Date();
  const timeStr = now.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const order = context.order;
  const map: Record<string, string> = {
    nome: order?.customerName?.trim() || 'Cliente',
    pedido: order?.code?.trim() || '#000',
    status: context.statusLabel,
    itens: order?.items?.trim() || 'seu pedido',
    endereco: order?.address?.trim() || 'endereço cadastrado',
    previsao: order?.eta?.trim() || 'em breve',
    empresa: context.businessName.trim() || 'Nossa Loja',
    hora: timeStr,
  };

  return String(template || '').replace(/\{([a-zA-Z_]+)\}/g, (match, key: string) => {
    const normalized = key.toLowerCase();
    return Object.prototype.hasOwnProperty.call(map, normalized) ? map[normalized] : match;
  });
}

function defaultStatuses(): StatusDefinition[] {
  return [
    {
      id: 'recebido',
      label: 'Pedido recebido',
      shortLabel: 'Recebido',
      tone: 'slate',
      autoSend: true,
      template:
        'Olá, {nome}! Recebemos o pedido {pedido} ({itens}) na {empresa}. Assim que iniciar o preparo, avisaremos por aqui.',
      sortOrder: 0,
      isDefault: true,
    },
    {
      id: 'em_preparo',
      label: 'Em preparo',
      shortLabel: 'Em preparo',
      tone: 'amber',
      autoSend: true,
      template:
        'Olá, {nome}! Seu pedido {pedido} já está em preparo. Previsão atual: {previsao}.',
      sortOrder: 1,
      isDefault: true,
    },
    {
      id: 'pronto',
      label: 'Pronto para retirada / despacho',
      shortLabel: 'Pronto',
      tone: 'blue',
      autoSend: false,
      template:
        'Oi, {nome}! O pedido {pedido} está pronto e embalado, aguardando o entregador.',
      sortOrder: 2,
      isDefault: true,
    },
    {
      id: 'saindo_entrega',
      label: 'Saindo para entrega',
      shortLabel: 'Saindo para entrega',
      tone: 'emerald',
      autoSend: true,
      template:
        'Boa notícia, {nome}! Seu pedido {pedido} acabou de sair para entrega às {hora}.\n\nItens: {itens}\nEndereço: {endereco}\nPrevisão: {previsao}\n\nQualquer dúvida é só responder esta mensagem. — {empresa}',
      sortOrder: 3,
      isDefault: true,
    },
    {
      id: 'entregue',
      label: 'Entregue',
      shortLabel: 'Entregue',
      tone: 'teal',
      autoSend: true,
      template:
        'Pedido {pedido} entregue às {hora}! Obrigado por comprar com a {empresa}, {nome}. Esperamos você em breve!',
      sortOrder: 4,
      isDefault: true,
    },
    {
      id: 'cancelado',
      label: 'Cancelado',
      shortLabel: 'Cancelado',
      tone: 'rose',
      autoSend: false,
      template:
        'Olá, {nome}. Informamos que o pedido {pedido} foi cancelado. Se precisar de ajuda ou quiser refazer, fale com a {empresa}.',
      sortOrder: 5,
      isDefault: true,
    },
  ];
}

function createInitialStore(): StoreSchema {
  const now = new Date();
  const minsAgo = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();
  return {
    settings: {
      businessName: 'RotaZap Entregas',
      autoReconnect: true,
      defaultCountryCode: '55',
      autoStartSession: true,
    },
    statuses: defaultStatuses(),
    orders: [
      {
        id: crypto.randomUUID(),
        code: '#1042',
        customerName: 'Marina Oliveira',
        phone: '5511900000001',
        items: '2x Pizza Margherita, 1x Refrigerante 2L',
        address: 'Rua das Acácias, 240 — Apto 42',
        eta: '25 a 35 min',
        notes: 'Interfone 42',
        statusId: 'em_preparo',
        notifyEnabled: true,
        lastMessageAt: null,
        lastMessageState: null,
        createdAt: minsAgo(24),
        updatedAt: minsAgo(10),
      },
      {
        id: crypto.randomUUID(),
        code: '#1043',
        customerName: 'Rafael Mendes',
        phone: '5511900000002',
        items: '1x Combo Família Executivo',
        address: 'Av. Paulista, 1180 — Portaria B',
        eta: '15 a 25 min',
        notes: 'Deixar na recepção',
        statusId: 'pronto',
        notifyEnabled: true,
        lastMessageAt: null,
        lastMessageState: null,
        createdAt: minsAgo(18),
        updatedAt: minsAgo(4),
      },
      {
        id: crypto.randomUUID(),
        code: '#1044',
        customerName: 'Beatriz Costa',
        phone: '5521900000003',
        items: '3x Marmita Fit Frango, 2x Suco Natural',
        address: 'Rua Voluntários da Pátria, 89',
        eta: '30 a 40 min',
        notes: 'Sem cebola',
        statusId: 'recebido',
        notifyEnabled: true,
        lastMessageAt: null,
        lastMessageState: null,
        createdAt: minsAgo(7),
        updatedAt: minsAgo(7),
      },
    ],
    logs: [],
    nextOrderSeq: 1045,
  };
}

let cachedStore: StoreSchema | null = null;

function persist(store: StoreSchema): void {
  const dir = getDataRoot();
  const tmpFile = path.resolve(dir, `.store.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpFile, STORE_FILE);
}

export function getStore(): StoreSchema {
  if (cachedStore) return cachedStore;
  getDataRoot();
  if (fs.existsSync(STORE_FILE)) {
    try {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreSchema>;
      cachedStore = {
        settings: {
          businessName: String(parsed.settings?.businessName || 'RotaZap Entregas'),
          autoReconnect:
            typeof parsed.settings?.autoReconnect === 'boolean'
              ? parsed.settings.autoReconnect
              : true,
          defaultCountryCode: String(parsed.settings?.defaultCountryCode || '55'),
          autoStartSession:
            typeof parsed.settings?.autoStartSession === 'boolean'
              ? parsed.settings.autoStartSession
              : true,
        },
        statuses:
          Array.isArray(parsed.statuses) && parsed.statuses.length > 0
            ? parsed.statuses
            : defaultStatuses(),
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
        nextOrderSeq:
          typeof parsed.nextOrderSeq === 'number' && Number.isFinite(parsed.nextOrderSeq)
            ? parsed.nextOrderSeq
            : 1045,
      };
      return cachedStore;
    } catch {
      cachedStore = createInitialStore();
      persist(cachedStore);
      return cachedStore;
    }
  }
  cachedStore = createInitialStore();
  persist(cachedStore);
  return cachedStore;
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const store = getStore();
  if (typeof patch.businessName === 'string') {
    store.settings.businessName = patch.businessName.trim().slice(0, 80) || 'RotaZap Entregas';
  }
  if (typeof patch.autoReconnect === 'boolean') {
    store.settings.autoReconnect = patch.autoReconnect;
  }
  if (typeof patch.autoStartSession === 'boolean') {
    store.settings.autoStartSession = patch.autoStartSession;
  }
  if (typeof patch.defaultCountryCode === 'string') {
    const cleanCc = patch.defaultCountryCode.replace(/\D/g, '').slice(0, 4);
    store.settings.defaultCountryCode = cleanCc || '55';
  }
  persist(store);
  return store.settings;
}

export function createOrder(input: {
  customerName: string;
  phone: string;
  items?: string;
  address?: string;
  eta?: string;
  notes?: string;
  code?: string;
  statusId?: string;
  notifyEnabled?: boolean;
}): OrderRecord {
  const store = getStore();
  const normalizedPhone = normalizePhoneDigits(input.phone, store.settings.defaultCountryCode);
  const firstStatusId = store.statuses[0]?.id || 'recebido';
  const validStatus = store.statuses.some((s) => s.id === input.statusId)
    ? String(input.statusId)
    : firstStatusId;

  const seq = store.nextOrderSeq++;
  const now = new Date().toISOString();
  const order: OrderRecord = {
    id: crypto.randomUUID(),
    code: String(input.code || `#${seq}`).trim().slice(0, 24) || `#${seq}`,
    customerName: String(input.customerName || '').trim().slice(0, 120),
    phone: normalizedPhone,
    items: String(input.items || '').trim().slice(0, 240),
    address: String(input.address || '').trim().slice(0, 240),
    eta: String(input.eta || '').trim().slice(0, 80),
    notes: String(input.notes || '').trim().slice(0, 240),
    statusId: validStatus,
    notifyEnabled: typeof input.notifyEnabled === 'boolean' ? input.notifyEnabled : true,
    lastMessageAt: null,
    lastMessageState: null,
    createdAt: now,
    updatedAt: now,
  };
  store.orders.unshift(order);
  persist(store);
  return order;
}

export function updateOrder(
  id: string,
  patch: Partial<
    Pick<
      OrderRecord,
      'code' | 'customerName' | 'phone' | 'items' | 'address' | 'eta' | 'notes' | 'notifyEnabled' | 'statusId' | 'lastMessageAt' | 'lastMessageState'
    >
  >
): OrderRecord | null {
  const store = getStore();
  const idx = store.orders.findIndex((o) => o.id === id);
  if (idx === -1) return null;
  const current = store.orders[idx];

  if (typeof patch.code === 'string' && patch.code.trim()) {
    current.code = patch.code.trim().slice(0, 24);
  }
  if (typeof patch.customerName === 'string' && patch.customerName.trim()) {
    current.customerName = patch.customerName.trim().slice(0, 120);
  }
  if (typeof patch.phone === 'string') {
    const normalized = normalizePhoneDigits(patch.phone, store.settings.defaultCountryCode);
    if (normalized.length >= 10) {
      current.phone = normalized;
    }
  }
  if (typeof patch.items === 'string') current.items = patch.items.trim().slice(0, 240);
  if (typeof patch.address === 'string') current.address = patch.address.trim().slice(0, 240);
  if (typeof patch.eta === 'string') current.eta = patch.eta.trim().slice(0, 80);
  if (typeof patch.notes === 'string') current.notes = patch.notes.trim().slice(0, 240);
  if (typeof patch.notifyEnabled === 'boolean') current.notifyEnabled = patch.notifyEnabled;
  if (typeof patch.statusId === 'string' && store.statuses.some((s) => s.id === patch.statusId)) {
    current.statusId = patch.statusId;
  }
  if (patch.lastMessageAt !== undefined) current.lastMessageAt = patch.lastMessageAt;
  if (patch.lastMessageState !== undefined) current.lastMessageState = patch.lastMessageState;
  current.updatedAt = new Date().toISOString();

  persist(store);
  return current;
}

export function deleteOrder(id: string): boolean {
  const store = getStore();
  const before = store.orders.length;
  store.orders = store.orders.filter((o) => o.id !== id);
  if (store.orders.length === before) return false;
  persist(store);
  return true;
}

const VALID_TONES: StatusTone[] = ['slate', 'amber', 'blue', 'emerald', 'teal', 'rose'];

export function createStatus(input: {
  label: string;
  shortLabel?: string;
  tone?: StatusTone;
  autoSend?: boolean;
  template: string;
}): StatusDefinition {
  const store = getStore();
  const rawSlug = String(input.label || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  let id = rawSlug || `status_${Date.now()}`;
  if (store.statuses.some((s) => s.id === id)) {
    id = `${id}_${Math.floor(Math.random() * 900 + 100)}`;
  }

  const tone: StatusTone = VALID_TONES.includes(input.tone as StatusTone)
    ? (input.tone as StatusTone)
    : 'emerald';

  const status: StatusDefinition = {
    id,
    label: String(input.label || '').trim().slice(0, 60),
    shortLabel: String(input.shortLabel || input.label || '').trim().slice(0, 28),
    tone,
    autoSend: typeof input.autoSend === 'boolean' ? input.autoSend : true,
    template: String(input.template || '').trim().slice(0, 1000),
    sortOrder: store.statuses.length,
    isDefault: false,
  };
  store.statuses.push(status);
  persist(store);
  return status;
}

export function updateStatus(
  id: string,
  patch: Partial<Pick<StatusDefinition, 'label' | 'shortLabel' | 'tone' | 'autoSend' | 'template'>>
): StatusDefinition | null {
  const store = getStore();
  const status = store.statuses.find((s) => s.id === id);
  if (!status) return null;
  if (typeof patch.label === 'string' && patch.label.trim()) {
    status.label = patch.label.trim().slice(0, 60);
  }
  if (typeof patch.shortLabel === 'string' && patch.shortLabel.trim()) {
    status.shortLabel = patch.shortLabel.trim().slice(0, 28);
  }
  if (patch.tone && VALID_TONES.includes(patch.tone)) {
    status.tone = patch.tone;
  }
  if (typeof patch.autoSend === 'boolean') {
    status.autoSend = patch.autoSend;
  }
  if (typeof patch.template === 'string') {
    status.template = patch.template.slice(0, 1000);
  }
  persist(store);
  return status;
}

export function deleteStatus(id: string): { ok: boolean; error?: string } {
  const store = getStore();
  if (store.statuses.length <= 2) {
    return { ok: false, error: 'Mantenha pelo menos 2 botões de status.' };
  }
  const idx = store.statuses.findIndex((s) => s.id === id);
  if (idx === -1) return { ok: false, error: 'Status não encontrado.' };
  const removed = store.statuses[idx];
  if (removed.isDefault) {
    return { ok: false, error: 'Botões padrão não podem ser excluídos, apenas editados.' };
  }
  store.statuses.splice(idx, 1);
  const fallbackId = store.statuses[0].id;
  for (const order of store.orders) {
    if (order.statusId === id) {
      order.statusId = fallbackId;
    }
  }
  persist(store);
  return { ok: true };
}

export function addLog(entry: Omit<MessageLog, 'id' | 'createdAt'>): MessageLog {
  const store = getStore();
  const log: MessageLog = {
    ...entry,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };
  store.logs.unshift(log);
  if (store.logs.length > MAX_LOGS) {
    store.logs = store.logs.slice(0, MAX_LOGS);
  }
  persist(store);
  return log;
}

export function updateLog(
  id: string,
  patch: Partial<Pick<MessageLog, 'state' | 'error' | 'whatsappMessageId'>>
): MessageLog | null {
  const store = getStore();
  const log = store.logs.find((l) => l.id === id);
  if (!log) return null;
  if (patch.state) log.state = patch.state;
  if (patch.error !== undefined) log.error = patch.error;
  if (patch.whatsappMessageId !== undefined) log.whatsappMessageId = patch.whatsappMessageId;
  persist(store);
  return log;
}

export function clearLogs(): void {
  const store = getStore();
  store.logs = [];
  persist(store);
}
