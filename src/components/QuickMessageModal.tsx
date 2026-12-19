import React, { useEffect, useState } from 'react';
import { Send, X } from 'lucide-react';
import { formatPhone } from '../lib/format.ts';
import type { OrderRecord } from '../types.ts';

interface QuickMessageModalProps {
  order: OrderRecord | null;
  whatsappConnected: boolean;
  onClose: () => void;
  onSend: (orderId: string, message: string) => Promise<boolean>;
}

export function QuickMessageModal({
  order,
  whatsappConnected,
  onClose,
  onSend,
}: QuickMessageModalProps) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (order) {
      setMessage(`Olá, ${order.customerName}! Sobre seu pedido ${order.code}: `);
    }
  }, [order]);

  if (!order) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!order || !message.trim()) return;
    setSending(true);
    const ok = await onSend(order.id, message.trim());
    setSending(false);
    if (ok) onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-msg-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-xl bg-white border border-[#DDE2DE] shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E7ECE8]">
          <div>
            <h2 id="quick-msg-title" className="text-base font-semibold text-[#141A16]">
              Enviar mensagem para {order.customerName}
            </h2>
            <p className="text-xs text-[#5C6660] font-mono tabular-nums mt-0.5">
              {order.code} · {formatPhone(order.phone)}
            </p>
          </div>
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
          {!whatsappConnected && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-sm text-amber-800">
              O WhatsApp está desconectado no momento. Conecte via QR Code ou número antes de enviar.
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
              Mensagem
            </label>
            <textarea
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Escreva a mensagem para o cliente..."
              className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3 py-2.5 text-sm text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A] resize-none"
              autoFocus
            />
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#4B554F] hover:text-[#141A16] hover:bg-[#F2F4F2] rounded-lg transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={sending || !message.trim() || !whatsappConnected}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#128C4A] hover:bg-[#0E703B] rounded-lg transition-colors disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {sending ? 'Enviando...' : 'Enviar agora'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
