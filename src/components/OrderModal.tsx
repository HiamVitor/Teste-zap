import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { OrderRecord, StatusDefinition } from '../types.ts';

interface OrderModalProps {
  open: boolean;
  onClose: () => void;
  statuses: StatusDefinition[];
  editingOrder: OrderRecord | null;
  whatsappConnected: boolean;
  onSave: (payload: {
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
  }) => Promise<boolean>;
}

export function OrderModal({
  open,
  onClose,
  statuses,
  editingOrder,
  whatsappConnected,
  onSave,
}: OrderModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [items, setItems] = useState('');
  const [address, setAddress] = useState('');
  const [eta, setEta] = useState('');
  const [notes, setNotes] = useState('');
  const [statusId, setStatusId] = useState(statuses[0]?.id || 'recebido');
  const [notifyEnabled, setNotifyEnabled] = useState(true);
  const [sendInitialMessage, setSendInitialMessage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingOrder) {
      setCustomerName(editingOrder.customerName);
      setPhone(editingOrder.phone);
      setCode(editingOrder.code);
      setItems(editingOrder.items);
      setAddress(editingOrder.address);
      setEta(editingOrder.eta);
      setNotes(editingOrder.notes);
      setStatusId(editingOrder.statusId);
      setNotifyEnabled(editingOrder.notifyEnabled);
      setSendInitialMessage(false);
    } else {
      setCustomerName('');
      setPhone('');
      setCode('');
      setItems('');
      setAddress('');
      setEta('25 a 35 min');
      setNotes('');
      setStatusId(statuses[0]?.id || 'recebido');
      setNotifyEnabled(true);
      setSendInitialMessage(whatsappConnected);
    }
  }, [open, editingOrder, statuses, whatsappConnected]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = customerName.trim();
    const digits = phone.replace(/\D/g, '');
    if (!cleanName) {
      setError('Informe o nome do cliente.');
      return;
    }
    if (digits.length < 10) {
      setError('Informe o número de WhatsApp com DDD (ex.: 11999998888).');
      return;
    }
    setSaving(true);
    setError(null);
    const ok = await onSave({
      id: editingOrder?.id,
      code: code.trim() || undefined,
      customerName: cleanName,
      phone: digits,
      items: items.trim(),
      address: address.trim(),
      eta: eta.trim(),
      notes: notes.trim(),
      statusId,
      notifyEnabled,
      sendInitialMessage: !editingOrder && sendInitialMessage,
    });
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl bg-white border border-[#DDE2DE] shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E7ECE8]">
          <h2 id="order-modal-title" className="text-base font-semibold text-[#141A16]">
            {editingOrder ? `Editar pedido ${editingOrder.code}` : 'Cadastrar pedido e cliente'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5C6660] hover:text-[#141A16] hover:bg-[#F2F4F2] transition-colors"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
                Nome do cliente *
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Ex.: Ana Paula Silva"
                className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3 py-2 text-sm text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A]"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
                Código (opcional)
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Auto (#1045)"
                className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3 py-2 text-sm font-mono text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
                WhatsApp cadastrado (com DDD) *
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="55 11 99999-8888"
                className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3 py-2 text-sm font-mono text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
                Previsão de entrega
              </label>
              <input
                type="text"
                value={eta}
                onChange={(e) => setEta(e.target.value)}
                placeholder="Ex.: 25 a 35 min"
                className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3 py-2 text-sm text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
              Itens / descrição
            </label>
            <input
              type="text"
              value={items}
              onChange={(e) => setItems(e.target.value)}
              placeholder="Ex.: 1x Pizza Grande, 1x Suco 1L"
              className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3 py-2 text-sm text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
              Endereço de entrega
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Ex.: Rua das Flores, 120 — Centro"
              className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3 py-2 text-sm text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {!editingOrder && (
              <div>
                <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
                  Status inicial
                </label>
                <select
                  value={statusId}
                  onChange={(e) => setStatusId(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3 py-2 text-sm text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A]"
                >
                  {statuses.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className={editingOrder ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
                Observação interna
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: Sem campainha, ligar ao chegar"
                className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3 py-2 text-sm text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A]"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-[#ECEFED]">
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={notifyEnabled}
                onChange={(e) => setNotifyEnabled(e.target.checked)}
                className="w-4 h-4 rounded accent-[#128C4A]"
              />
              <span className="text-sm text-[#2A332D]">
                Enviar WhatsApp automático quando eu clicar em um status
              </span>
            </label>

            {!editingOrder && (
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={sendInitialMessage}
                  disabled={!notifyEnabled || !whatsappConnected}
                  onChange={(e) => setSendInitialMessage(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#128C4A] disabled:opacity-40"
                />
                <span className={`text-sm ${whatsappConnected ? 'text-[#2A332D]' : 'text-[#7B857F]'}`}>
                  Disparar mensagem do status inicial ao salvar
                  {!whatsappConnected ? ' (conecte o WhatsApp primeiro)' : ''}
                </span>
              </label>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#4B554F] hover:text-[#141A16] hover:bg-[#F2F4F2] rounded-lg transition-colors whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#128C4A] hover:bg-[#0E703B] rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {saving ? 'Salvando...' : editingOrder ? 'Salvar alterações' : 'Cadastrar pedido'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
