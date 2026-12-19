export type StatusTone = 'slate' | 'amber' | 'blue' | 'emerald' | 'teal' | 'rose';

export interface StatusDefinition {
  id: string;
  label: string;
  shortLabel: string;
  tone: StatusTone;
  autoSend: boolean;
  template: string;
  sortOrder: number;
  isDefault?: boolean;
}

export interface OrderRecord {
  id: string;
  code: string;
  customerName: string;
  phone: string;
  items: string;
  address: string;
  eta: string;
  notes: string;
  statusId: string;
  notifyEnabled: boolean;
  lastMessageAt: string | null;
  lastMessageState: 'sent' | 'failed' | 'queued' | null;
  createdAt: string;
  updatedAt: string;
}

export interface MessageLog {
  id: string;
  orderId: string | null;
  orderCode: string | null;
  customerName: string;
  phone: string;
  statusId: string | null;
  statusLabel: string;
  message: string;
  trigger: 'auto' | 'manual' | 'test';
  state: 'sent' | 'failed' | 'queued';
  error: string | null;
  whatsappMessageId: string | null;
  createdAt: string;
}

export interface AppSettings {
  businessName: string;
  autoReconnect: boolean;
  defaultCountryCode: string;
  autoStartSession: boolean;
}

export type WhatsAppConnectionPhase =
  | 'disconnected'
  | 'connecting'
  | 'qr_ready'
  | 'pairing_ready'
  | 'reconnecting'
  | 'connected'
  | 'error';

export interface WhatsAppState {
  phase: WhatsAppConnectionPhase;
  mode: 'qr' | 'phone' | null;
  qrDataUrl: string | null;
  pairingCode: string | null;
  pairingPhone: string | null;
  connectedPhone: string | null;
  connectedName: string | null;
  connectedAt: string | null;
  hasSavedSession: boolean;
  reconnectAttempt: number;
  nextReconnectInSec: number | null;
  lastError: string | null;
  lastEventAt: string;
  keepAliveActive: boolean;
}

export interface BootstrapPayload {
  whatsapp: WhatsAppState;
  statuses: StatusDefinition[];
  orders: OrderRecord[];
  logs: MessageLog[];
  settings: AppSettings;
}

export interface DispatchOutcome {
  attempted: boolean;
  state: 'sent' | 'failed' | 'queued' | 'skipped';
  reason?: string;
  log?: MessageLog;
}
