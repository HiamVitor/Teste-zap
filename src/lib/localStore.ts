import type {
  AppSettings,
  MessageLog,
  OrderRecord,
  StatusDefinition,
  StatusTone,
} from '../types.ts';

const LOCAL_STORAGE_KEY = 'rotazap_local_store_v1';
const API_BASE_KEY = 'rotazap_api_base_url';

export interface LocalStoreData {
  settings: AppSettings;
  statuses: StatusDefinition[];
  orders: OrderRecord[];
  logs: MessageLog[];
  nextOrderSeq: number;
}

export function getSavedApiBaseUrl(): string {
  try {
    const raw = window.localStorage.getItem(API_BASE_KEY) || '';
    return validateApiBaseUrl(raw);
  } catch {
    return '';
  }
}

export function saveApiBaseUrl(raw: string): string {
  const clean = validateApiBaseUrl(raw);
  try {
    if (clean) {
      window.localStorage.setItem(API_BASE_KEY, clean);
    } else {
      window.localStorage.removeItem(API_BASE_KEY);
    }
  } catch {
    // Ignora erro de storage bloqueado
  }
  return clean;
}

export function validateApiBaseUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function normalizeDigits(raw: string, defaultCountryCode = '55'): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  const cc = String(defaultCountryCode || '55').replace(/\D/g, '') || '55';
  if (digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) {
    return `${cc}${digits}`;
  }
  return digits;
}

export function buildWhatsAppDeepLink(
  rawPhone: string,
  text: string,
  defaultCountryCode = '55'
): string {
  const digits = normalizeDigits(rawPhone, defaultCountryCode);
  if (!digits) return 'https://wa.me/';
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function defaultStatuses(): StatusDefinition[] {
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

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function initialLocalStore(): LocalStoreData {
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
        id: makeId(),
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
        id: makeId(),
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
        id: makeId(),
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

export function loadLocalStore(): LocalStoreData {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      const seed = initialLocalStore();
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
    return {
      settings: parsed.settings || initialLocalStore().settings,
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
  } catch {
    return initialLocalStore();
  }
}

export function saveLocalStore(data: LocalStoreData): void {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignora caso storage esteja cheio ou bloqueado
  }
}

export function createLocalOrder(
  store: LocalStoreData,
  input: {
    code?: string;
    customerName: string;
    phone: string;
    items: string;
    address: string;
    eta: string;
    notes: string;
    statusId?: string;
    notifyEnabled: boolean;
  }
): { store: LocalStoreData; order: OrderRecord } {
  const seq = store.nextOrderSeq;
  const now = new Date().toISOString();
  const order: OrderRecord = {
    id: makeId(),
    code: (input.code || `#${seq}`).trim() || `#${seq}`,
    customerName: input.customerName.trim(),
    phone: normalizeDigits(input.phone, store.settings.defaultCountryCode),
    items: input.items.trim(),
    address: input.address.trim(),
    eta: input.eta.trim(),
    notes: input.notes.trim(),
    statusId: store.statuses.some((s) => s.id === input.statusId)
      ? String(input.statusId)
      : store.statuses[0]?.id || 'recebido',
    notifyEnabled: input.notifyEnabled,
    lastMessageAt: null,
    lastMessageState: null,
    createdAt: now,
    updatedAt: now,
  };
  const next: LocalStoreData = {
    ...store,
    orders: [order, ...store.orders],
    nextOrderSeq: seq + 1,
  };
  saveLocalStore(next);
  return { store: next, order };
}

export function createLocalStatus(
  store: LocalStoreData,
  input: {
    label: string;
    shortLabel: string;
    tone: StatusTone;
    autoSend: boolean;
    template: string;
  }
): { store: LocalStoreData; status: StatusDefinition } {
  const slug =
    input.label
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || `status_${Date.now()}`;

  const status: StatusDefinition = {
    id: store.statuses.some((s) => s.id === slug) ? `${slug}_${Date.now() % 1000}` : slug,
    label: input.label.trim(),
    shortLabel: input.shortLabel.trim() || input.label.trim(),
    tone: input.tone,
    autoSend: input.autoSend,
    template: input.template,
    sortOrder: store.statuses.length,
    isDefault: false,
  };
  const next: LocalStoreData = {
    ...store,
    statuses: [...store.statuses, status],
  };
  saveLocalStore(next);
  return { store: next, status };
}

export function appendLocalLog(
  store: LocalStoreData,
  entry: Omit<MessageLog, 'id' | 'createdAt'>
): { store: LocalStoreData; log: MessageLog } {
  const log: MessageLog = {
    ...entry,
    id: makeId(),
    createdAt: new Date().toISOString(),
  };
  const next: LocalStoreData = {
    ...store,
    logs: [log, ...store.logs].slice(0, 250),
  };
  saveLocalStore(next);
  return { store: next, log };
}
