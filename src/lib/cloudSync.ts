import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase.ts';
import type {
  AppSettings,
  MessageLog,
  OrderRecord,
  StatusDefinition,
  StatusTone,
} from '../types.ts';
import { defaultStatuses, normalizeDigits } from './localStore.ts';

export interface CloudWorkspaceMeta {
  businessName: string;
  defaultCountryCode: string;
  autoReconnect: boolean;
  autoStartSession: boolean;
  relayConnected: boolean;
  relayPhone: string;
  relayName: string;
  relayHeartbeatAt: string | null;
}

export interface CloudDispatchJob {
  id: string;
  ownerId: string;
  orderId: string;
  orderCode: string;
  customerName: string;
  phone: string;
  statusId: string;
  statusLabel: string;
  message: string;
  trigger: 'auto' | 'manual' | 'test';
  state: 'pending' | 'processing' | 'sent' | 'failed';
  error: string;
  whatsappMessageId: string;
  origin: string;
  createdAt: string;
}

function safeId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.slice(0, 64);
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

export function jobToMessageLog(job: CloudDispatchJob): MessageLog {
  return {
    id: job.id,
    orderId: job.orderId || null,
    orderCode: job.orderCode || null,
    customerName: job.customerName,
    phone: job.phone,
    statusId: job.statusId || null,
    statusLabel: `${job.statusLabel}${job.origin ? ` (${job.origin})` : ''}`,
    message: job.message,
    trigger: job.trigger,
    state: job.state === 'sent' ? 'sent' : job.state === 'failed' ? 'failed' : 'queued',
    error: job.error || null,
    whatsappMessageId: job.whatsappMessageId || null,
    createdAt: job.createdAt,
  };
}

export async function ensureCloudWorkspace(
  uid: string,
  initialSettings: AppSettings,
  seedStatuses: StatusDefinition[],
  seedOrders: OrderRecord[]
): Promise<void> {
  const wsPath = `workspaces/${uid}`;
  try {
    const wsRef = doc(db, 'workspaces', uid);
    const snap = await getDoc(wsRef);
    if (!snap.exists()) {
      await setDoc(wsRef, {
        ownerId: uid,
        businessName: clampStr(initialSettings.businessName || 'RotaZap Entregas', 80),
        defaultCountryCode:
          clampStr(initialSettings.defaultCountryCode.replace(/\D/g, '') || '55', 4) || '55',
        autoReconnect: Boolean(initialSettings.autoReconnect),
        autoStartSession: Boolean(initialSettings.autoStartSession),
        relayConnected: false,
        relayPhone: '',
        relayName: '',
        updatedAt: serverTimestamp(),
      });

      const batch = writeBatch(db);
      const statusesToSeed = seedStatuses.length > 0 ? seedStatuses : defaultStatuses();
      statusesToSeed.slice(0, 12).forEach((st, idx) => {
        const cleanId = st.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || `st_${idx}`;
        batch.set(doc(db, 'workspaces', uid, 'statuses', cleanId), {
          ownerId: uid,
          label: clampStr(st.label, 60) || 'Status',
          shortLabel: clampStr(st.shortLabel || st.label, 28) || 'Status',
          tone: st.tone,
          autoSend: Boolean(st.autoSend),
          template: clampStr(st.template, 1000),
          sortOrder: Math.min(100, Math.max(0, idx)),
          isDefault: Boolean(st.isDefault),
          updatedAt: serverTimestamp(),
        });
      });

      seedOrders.slice(0, 8).forEach((order) => {
        const cleanId = safeId('ord');
        const digits = normalizeDigits(order.phone, initialSettings.defaultCountryCode).slice(0, 20);
        if (digits.length < 10) return;
        batch.set(doc(db, 'workspaces', uid, 'orders', cleanId), {
          ownerId: uid,
          code: clampStr(order.code, 24) || '#001',
          customerName: clampStr(order.customerName, 120) || 'Cliente',
          phone: digits,
          items: clampStr(order.items, 240),
          address: clampStr(order.address, 240),
          eta: clampStr(order.eta, 80),
          notes: clampStr(order.notes, 240),
          statusId: order.statusId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'recebido',
          notifyEnabled: Boolean(order.notifyEnabled),
          lastMessageAt: order.lastMessageAt ? clampStr(order.lastMessageAt, 40) : '',
          lastMessageState: order.lastMessageState || 'none',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, wsPath);
  }
}

export function subscribeWorkspace(
  uid: string,
  onData: (meta: CloudWorkspaceMeta) => void
): Unsubscribe {
  const wsPath = `workspaces/${uid}`;
  return onSnapshot(
    doc(db, 'workspaces', uid),
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      onData({
        businessName: String(d.businessName || 'RotaZap Entregas'),
        defaultCountryCode: String(d.defaultCountryCode || '55'),
        autoReconnect: Boolean(d.autoReconnect),
        autoStartSession: Boolean(d.autoStartSession),
        relayConnected: Boolean(d.relayConnected),
        relayPhone: String(d.relayPhone || ''),
        relayName: String(d.relayName || ''),
        relayHeartbeatAt: d.relayHeartbeatAt ? tsToIso(d.relayHeartbeatAt) : null,
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, wsPath);
    }
  );
}

export function subscribeOrders(
  uid: string,
  onData: (orders: OrderRecord[]) => void
): Unsubscribe {
  const ordersPath = `workspaces/${uid}/orders`;
  const q = query(
    collection(db, 'workspaces', uid, 'orders'),
    where('ownerId', '==', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: OrderRecord[] = snap.docs
        .map((d) => {
          const v = d.data();
          const lms = String(v.lastMessageState || 'none');
          const lastMessageState: OrderRecord['lastMessageState'] =
            lms === 'sent' || lms === 'failed' || lms === 'queued' ? lms : null;
          return {
            id: d.id,
            code: String(v.code || ''),
            customerName: String(v.customerName || ''),
            phone: String(v.phone || ''),
            items: String(v.items || ''),
            address: String(v.address || ''),
            eta: String(v.eta || ''),
            notes: String(v.notes || ''),
            statusId: String(v.statusId || 'recebido'),
            notifyEnabled: Boolean(v.notifyEnabled),
            lastMessageAt: v.lastMessageAt ? String(v.lastMessageAt) : null,
            lastMessageState,
            createdAt: tsToIso(v.createdAt),
            updatedAt: tsToIso(v.updatedAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, ordersPath);
    }
  );
}

export function subscribeStatuses(
  uid: string,
  onData: (statuses: StatusDefinition[]) => void
): Unsubscribe {
  const statusesPath = `workspaces/${uid}/statuses`;
  const q = query(
    collection(db, 'workspaces', uid, 'statuses'),
    where('ownerId', '==', uid),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: StatusDefinition[] = snap.docs
        .map((d) => {
          const v = d.data();
          return {
            id: d.id,
            label: String(v.label || ''),
            shortLabel: String(v.shortLabel || v.label || ''),
            tone: (v.tone as StatusTone) || 'slate',
            autoSend: Boolean(v.autoSend),
            template: String(v.template || ''),
            sortOrder: Number(v.sortOrder ?? 0),
            isDefault: Boolean(v.isDefault),
          };
        })
        .sort((a, b) => a.sortOrder - b.sortOrder);
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, statusesPath);
    }
  );
}

export function subscribeDispatchQueue(
  uid: string,
  onData: (jobs: CloudDispatchJob[]) => void
): Unsubscribe {
  const qPath = `workspaces/${uid}/dispatch_queue`;
  const q = query(
    collection(db, 'workspaces', uid, 'dispatch_queue'),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: CloudDispatchJob[] = snap.docs.map((d) => {
        const v = d.data();
        return {
          id: d.id,
          ownerId: String(v.ownerId || uid),
          orderId: String(v.orderId || ''),
          orderCode: String(v.orderCode || ''),
          customerName: String(v.customerName || ''),
          phone: String(v.phone || ''),
          statusId: String(v.statusId || ''),
          statusLabel: String(v.statusLabel || ''),
          message: String(v.message || ''),
          trigger: (v.trigger as 'auto' | 'manual' | 'test') || 'auto',
          state: (v.state as 'pending' | 'processing' | 'sent' | 'failed') || 'pending',
          error: String(v.error || ''),
          whatsappMessageId: String(v.whatsappMessageId || ''),
          origin: String(v.origin || ''),
          createdAt: tsToIso(v.createdAt),
        };
      });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, qPath);
    }
  );
}

export async function updateCloudSettings(
  uid: string,
  patch: Partial<AppSettings>
): Promise<void> {
  const wsPath = `workspaces/${uid}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.businessName !== undefined) {
      clean.businessName = clampStr(patch.businessName || 'RotaZap Entregas', 80);
    }
    if (patch.defaultCountryCode !== undefined) {
      clean.defaultCountryCode =
        clampStr(patch.defaultCountryCode.replace(/\D/g, '') || '55', 4) || '55';
    }
    if (patch.autoReconnect !== undefined) clean.autoReconnect = Boolean(patch.autoReconnect);
    if (patch.autoStartSession !== undefined) {
      clean.autoStartSession = Boolean(patch.autoStartSession);
    }
    await updateDoc(doc(db, 'workspaces', uid), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, wsPath);
  }
}

export async function publishRelayStatus(
  uid: string,
  connected: boolean,
  phone: string | null,
  name: string | null
): Promise<void> {
  const wsPath = `workspaces/${uid}`;
  try {
    await updateDoc(doc(db, 'workspaces', uid), {
      relayConnected: connected,
      relayPhone: clampStr(phone || '', 24),
      relayName: clampStr(name || '', 80),
      relayHeartbeatAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, wsPath);
  }
}

export async function saveCloudOrder(
  uid: string,
  input: {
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
  },
  defaultCountryCode: string
): Promise<string> {
  const digits = normalizeDigits(input.phone, defaultCountryCode).slice(0, 20);
  if (input.id) {
    const orderPath = `workspaces/${uid}/orders/${input.id}`;
    try {
      await updateDoc(doc(db, 'workspaces', uid, 'orders', input.id), {
        code: clampStr(input.code || '#000', 24) || '#000',
        customerName: clampStr(input.customerName, 120),
        phone: digits,
        items: clampStr(input.items, 240),
        address: clampStr(input.address, 240),
        eta: clampStr(input.eta, 80),
        notes: clampStr(input.notes, 240),
        notifyEnabled: Boolean(input.notifyEnabled),
        updatedAt: serverTimestamp(),
      });
      return input.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, orderPath);
    }
  }

  const newId = safeId('ord');
  const orderPath = `workspaces/${uid}/orders/${newId}`;
  try {
    const fallbackCode = `#${Math.floor(1000 + Math.random() * 9000)}`;
    await setDoc(doc(db, 'workspaces', uid, 'orders', newId), {
      ownerId: uid,
      code: clampStr(input.code || fallbackCode, 24) || fallbackCode,
      customerName: clampStr(input.customerName, 120),
      phone: digits,
      items: clampStr(input.items, 240),
      address: clampStr(input.address, 240),
      eta: clampStr(input.eta, 80),
      notes: clampStr(input.notes, 240),
      statusId: (input.statusId || 'recebido').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
      notifyEnabled: Boolean(input.notifyEnabled),
      lastMessageAt: '',
      lastMessageState: 'none',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, orderPath);
  }
}

export async function updateCloudOrderStatus(
  uid: string,
  orderId: string,
  statusId: string,
  lastMessageState: 'none' | 'queued' | 'sent' | 'failed',
  lastMessageAt?: string
): Promise<void> {
  const orderPath = `workspaces/${uid}/orders/${orderId}`;
  try {
    const clean: Record<string, unknown> = {
      statusId: statusId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
      lastMessageState,
      updatedAt: serverTimestamp(),
    };
    if (lastMessageAt !== undefined) {
      clean.lastMessageAt = clampStr(lastMessageAt, 40);
    }
    await updateDoc(doc(db, 'workspaces', uid, 'orders', orderId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, orderPath);
  }
}

export async function updateCloudOrderNotify(
  uid: string,
  orderId: string,
  notifyEnabled: boolean
): Promise<void> {
  const orderPath = `workspaces/${uid}/orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'workspaces', uid, 'orders', orderId), {
      notifyEnabled: Boolean(notifyEnabled),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, orderPath);
  }
}

export async function deleteCloudOrder(uid: string, orderId: string): Promise<void> {
  const orderPath = `workspaces/${uid}/orders/${orderId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', uid, 'orders', orderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, orderPath);
  }
}

export async function saveCloudStatusButton(
  uid: string,
  id: string | null,
  data: {
    label: string;
    shortLabel: string;
    tone: StatusTone;
    autoSend: boolean;
    template: string;
    sortOrder: number;
    isDefault: boolean;
  }
): Promise<string> {
  const statusId =
    id ||
    data.label
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) ||
    safeId('st');
  const statusPath = `workspaces/${uid}/statuses/${statusId}`;
  try {
    if (id) {
      await updateDoc(doc(db, 'workspaces', uid, 'statuses', id), {
        label: clampStr(data.label, 60),
        shortLabel: clampStr(data.shortLabel || data.label, 28),
        tone: data.tone,
        autoSend: Boolean(data.autoSend),
        template: clampStr(data.template, 1000),
        sortOrder: Math.min(100, Math.max(0, data.sortOrder)),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'workspaces', uid, 'statuses', statusId), {
        ownerId: uid,
        label: clampStr(data.label, 60),
        shortLabel: clampStr(data.shortLabel || data.label, 28),
        tone: data.tone,
        autoSend: Boolean(data.autoSend),
        template: clampStr(data.template, 1000),
        sortOrder: Math.min(100, Math.max(0, data.sortOrder)),
        isDefault: false,
        updatedAt: serverTimestamp(),
      });
    }
    return statusId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, statusPath);
  }
}

export async function deleteCloudStatusButton(uid: string, statusId: string): Promise<void> {
  const statusPath = `workspaces/${uid}/statuses/${statusId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', uid, 'statuses', statusId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, statusPath);
  }
}

export async function enqueueCloudDispatch(
  uid: string,
  payload: {
    orderId?: string | null;
    orderCode?: string | null;
    customerName: string;
    phone: string;
    statusId?: string | null;
    statusLabel: string;
    message: string;
    trigger: 'auto' | 'manual' | 'test';
  },
  defaultCountryCode: string
): Promise<string> {
  const jobId = safeId('job');
  const jobPath = `workspaces/${uid}/dispatch_queue/${jobId}`;
  const originHost =
    typeof window !== 'undefined' ? window.location.hostname.slice(0, 80) : 'web';
  try {
    await setDoc(doc(db, 'workspaces', uid, 'dispatch_queue', jobId), {
      ownerId: uid,
      orderId: clampStr(payload.orderId || '', 128),
      orderCode: clampStr(payload.orderCode || '', 24),
      customerName: clampStr(payload.customerName, 120),
      phone: normalizeDigits(payload.phone, defaultCountryCode).slice(0, 20),
      statusId: clampStr(payload.statusId || '', 64),
      statusLabel: clampStr(payload.statusLabel, 60),
      message: clampStr(payload.message, 1000),
      trigger: payload.trigger,
      state: 'pending',
      error: '',
      whatsappMessageId: '',
      origin: originHost || 'web',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return jobId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, jobPath);
  }
}

export async function claimCloudDispatchJob(uid: string, jobId: string): Promise<void> {
  const jobPath = `workspaces/${uid}/dispatch_queue/${jobId}`;
  try {
    await updateDoc(doc(db, 'workspaces', uid, 'dispatch_queue', jobId), {
      state: 'processing',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, jobPath);
  }
}

export async function finishCloudDispatchJob(
  uid: string,
  jobId: string,
  result: { state: 'sent' | 'failed'; error?: string; whatsappMessageId?: string | null },
  orderId?: string
): Promise<void> {
  const jobPath = `workspaces/${uid}/dispatch_queue/${jobId}`;
  try {
    await updateDoc(doc(db, 'workspaces', uid, 'dispatch_queue', jobId), {
      state: result.state,
      error: clampStr(result.error || '', 300),
      whatsappMessageId: clampStr(result.whatsappMessageId || '', 128),
      updatedAt: serverTimestamp(),
    });
    if (orderId) {
      await updateDoc(doc(db, 'workspaces', uid, 'orders', orderId), {
        lastMessageAt: new Date().toISOString(),
        lastMessageState: result.state,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, jobPath);
  }
}

export async function retryCloudDispatchJob(uid: string, jobId: string): Promise<void> {
  const jobPath = `workspaces/${uid}/dispatch_queue/${jobId}`;
  try {
    await updateDoc(doc(db, 'workspaces', uid, 'dispatch_queue', jobId), {
      state: 'pending',
      error: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, jobPath);
  }
}

export async function clearCloudDispatchHistory(uid: string): Promise<void> {
  const qPath = `workspaces/${uid}/dispatch_queue`;
  try {
    const q = query(
      collection(db, 'workspaces', uid, 'dispatch_queue'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, qPath);
  }
}
