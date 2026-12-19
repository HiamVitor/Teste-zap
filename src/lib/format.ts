import type { OrderRecord, StatusTone, WhatsAppConnectionPhase } from '../types.ts';

export function formatPhone(raw: string | null | undefined): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '—';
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
  return `+${digits}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getPhaseMeta(phase: WhatsAppConnectionPhase): {
  label: string;
  shortLabel: string;
  dotClass: string;
  textClass: string;
} {
  switch (phase) {
    case 'connected':
      return {
        label: 'WhatsApp conectado',
        shortLabel: 'Conectado',
        dotClass: 'bg-[#128C4A]',
        textClass: 'text-[#0E703B]',
      };
    case 'qr_ready':
      return {
        label: 'Aguardando leitura do QR Code',
        shortLabel: 'Aguardando QR',
        dotClass: 'bg-amber-500',
        textClass: 'text-amber-700',
      };
    case 'pairing_ready':
      return {
        label: 'Aguardando código no celular',
        shortLabel: 'Aguardando código',
        dotClass: 'bg-amber-500',
        textClass: 'text-amber-700',
      };
    case 'connecting':
      return {
        label: 'Conectando ao WhatsApp...',
        shortLabel: 'Conectando',
        dotClass: 'bg-amber-500',
        textClass: 'text-amber-700',
      };
    case 'reconnecting':
      return {
        label: 'Reconectando automaticamente...',
        shortLabel: 'Reconectando',
        dotClass: 'bg-amber-500',
        textClass: 'text-amber-700',
      };
    case 'error':
      return {
        label: 'Erro de conexão',
        shortLabel: 'Erro',
        dotClass: 'bg-red-600',
        textClass: 'text-red-700',
      };
    default:
      return {
        label: 'Desconectado',
        shortLabel: 'Desconectado',
        dotClass: 'bg-[#8B968F]',
        textClass: 'text-[#5C6660]',
      };
  }
}

export function getToneClasses(tone: StatusTone): {
  activeBtn: string;
  idleBtn: string;
  labelText: string;
  swatch: string;
} {
  switch (tone) {
    case 'emerald':
      return {
        activeBtn: 'bg-[#128C4A] text-white border-[#128C4A]',
        idleBtn:
          'bg-white text-[#141A16] border-[#D8DED9] hover:border-[#128C4A] hover:text-[#0E703B] hover:bg-[#F1F8F4]',
        labelText: 'text-[#0E703B]',
        swatch: 'bg-[#128C4A]',
      };
    case 'teal':
      return {
        activeBtn: 'bg-teal-700 text-white border-teal-700',
        idleBtn:
          'bg-white text-[#141A16] border-[#D8DED9] hover:border-teal-600 hover:text-teal-800 hover:bg-teal-50/60',
        labelText: 'text-teal-700',
        swatch: 'bg-teal-700',
      };
    case 'amber':
      return {
        activeBtn: 'bg-amber-600 text-white border-amber-600',
        idleBtn:
          'bg-white text-[#141A16] border-[#D8DED9] hover:border-amber-500 hover:text-amber-800 hover:bg-amber-50/60',
        labelText: 'text-amber-700',
        swatch: 'bg-amber-600',
      };
    case 'blue':
      return {
        activeBtn: 'bg-blue-700 text-white border-blue-700',
        idleBtn:
          'bg-white text-[#141A16] border-[#D8DED9] hover:border-blue-600 hover:text-blue-800 hover:bg-blue-50/60',
        labelText: 'text-blue-700',
        swatch: 'bg-blue-700',
      };
    case 'rose':
      return {
        activeBtn: 'bg-red-700 text-white border-red-700',
        idleBtn:
          'bg-white text-[#141A16] border-[#D8DED9] hover:border-red-500 hover:text-red-700 hover:bg-red-50/60',
        labelText: 'text-red-700',
        swatch: 'bg-red-700',
      };
    default:
      return {
        activeBtn: 'bg-[#26302A] text-white border-[#26302A]',
        idleBtn:
          'bg-white text-[#141A16] border-[#D8DED9] hover:border-[#5C6660] hover:bg-[#F3F5F3]',
        labelText: 'text-[#4B554F]',
        swatch: 'bg-[#4B554F]',
      };
  }
}

export function previewTemplate(
  template: string,
  statusLabel: string,
  businessName: string,
  sampleOrder?: Partial<OrderRecord> | null
): string {
  const timeStr = new Date().toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const map: Record<string, string> = {
    nome: sampleOrder?.customerName || 'Marina Oliveira',
    pedido: sampleOrder?.code || '#1042',
    status: statusLabel || 'Saindo para entrega',
    itens: sampleOrder?.items || '2x Pizza Margherita, 1x Refrigerante 2L',
    endereco: sampleOrder?.address || 'Rua das Acácias, 240 — Apto 42',
    previsao: sampleOrder?.eta || '25 a 35 min',
    empresa: businessName || 'RotaZap Entregas',
    hora: timeStr,
  };
  return String(template || '').replace(/\{([a-zA-Z_]+)\}/g, (match, key: string) => {
    const normalized = key.toLowerCase();
    return Object.prototype.hasOwnProperty.call(map, normalized) ? map[normalized] : match;
  });
}

export async function apiRequest<T>(
  url: string,
  options?: RequestInit,
  baseUrl = ''
): Promise<{ ok: boolean; status: number; data: T }> {
  const fullUrl = baseUrl ? `${baseUrl.replace(/\/+$/, '')}${url}` : url;
  const res = await fetch(fullUrl, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return {
      ok: false,
      status: res.status,
      data: {} as T,
    };
  }
  let data: T;
  try {
    data = (await res.json()) as T;
  } catch {
    return { ok: false, status: res.status, data: {} as T };
  }
  return { ok: res.ok, status: res.status, data };
}

export const TEMPLATE_VARIABLES = [
  { key: '{nome}', desc: 'Nome do cliente' },
  { key: '{pedido}', desc: 'Número do pedido' },
  { key: '{status}', desc: 'Nome do status' },
  { key: '{itens}', desc: 'Itens do pedido' },
  { key: '{endereco}', desc: 'Endereço de entrega' },
  { key: '{previsao}', desc: 'Tempo estimado' },
  { key: '{empresa}', desc: 'Nome da empresa' },
  { key: '{hora}', desc: 'Horário atual' },
];
