import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  TEMPLATE_VARIABLES,
  getToneClasses,
  previewTemplate,
} from '../lib/format.ts';
import type { AppSettings, OrderRecord, StatusDefinition, StatusTone } from '../types.ts';

interface TemplatesViewProps {
  statuses: StatusDefinition[];
  settings: AppSettings;
  sampleOrder: OrderRecord | null;
  onUpdateStatus: (
    id: string,
    patch: Partial<Pick<StatusDefinition, 'label' | 'shortLabel' | 'tone' | 'autoSend' | 'template'>>
  ) => Promise<boolean>;
  onCreateStatus: (payload: {
    label: string;
    shortLabel: string;
    tone: StatusTone;
    autoSend: boolean;
    template: string;
  }) => Promise<StatusDefinition | null>;
  onDeleteStatus: (id: string) => Promise<boolean>;
}

const TONE_OPTIONS: { value: StatusTone; label: string }[] = [
  { value: 'emerald', label: 'Verde' },
  { value: 'amber', label: 'Âmbar' },
  { value: 'blue', label: 'Azul' },
  { value: 'teal', label: 'Turquesa' },
  { value: 'slate', label: 'Grafite' },
  { value: 'rose', label: 'Vermelho' },
];

export function TemplatesView({
  statuses,
  settings,
  sampleOrder,
  onUpdateStatus,
  onCreateStatus,
  onDeleteStatus,
}: TemplatesViewProps) {
  const [selectedId, setSelectedId] = useState<string>(
    statuses.find((s) => s.id === 'saindo_entrega')?.id || statuses[0]?.id || ''
  );
  const [creating, setCreating] = useState(false);

  const selected = statuses.find((s) => s.id === selectedId) || statuses[0] || null;

  const [label, setLabel] = useState('');
  const [shortLabel, setShortLabel] = useState('');
  const [tone, setTone] = useState<StatusTone>('emerald');
  const [autoSend, setAutoSend] = useState(true);
  const [template, setTemplate] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (creating) return;
    if (!selected) return;
    setLabel(selected.label);
    setShortLabel(selected.shortLabel);
    setTone(selected.tone);
    setAutoSend(selected.autoSend);
    setTemplate(selected.template);
  }, [selected, creating]);

  function startNew() {
    setCreating(true);
    setLabel('');
    setShortLabel('');
    setTone('emerald');
    setAutoSend(true);
    setTemplate(
      'Olá, {nome}! Seu pedido {pedido} agora está com status: {status}. Qualquer dúvida estamos por aqui — {empresa}.'
    );
  }

  function insertVar(variable: string) {
    setTemplate((prev) => `${prev}${prev && !prev.endsWith(' ') && !prev.endsWith('\n') ? ' ' : ''}${variable}`);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) return;
    setSaving(true);
    try {
      if (creating) {
        const created = await onCreateStatus({
          label: label.trim(),
          shortLabel: shortLabel.trim() || label.trim(),
          tone,
          autoSend,
          template: template.trim(),
        });
        if (created) {
          setCreating(false);
          setSelectedId(created.id);
        }
      } else if (selected) {
        await onUpdateStatus(selected.id, {
          label: label.trim(),
          shortLabel: shortLabel.trim() || label.trim(),
          tone,
          autoSend,
          template,
        });
      }
    } finally {
      setSaving(false);
    }
  }

  const previewText = previewTemplate(
    template,
    label || 'Status',
    settings.businessName,
    sampleOrder
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Lista de botões de status */}
      <aside className="lg:col-span-4 rounded-xl bg-white border border-[#E2E6E3] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#ECEFED]">
          <h2 className="text-sm font-semibold text-[#141A16]">Botões de status</h2>
          <button
            type="button"
            onClick={startNew}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#0E703B] hover:bg-[#EFF7F2] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo botão
          </button>
        </div>

        <ul className="divide-y divide-[#ECEFED]">
          {statuses.map((st) => {
            const active = !creating && st.id === selected?.id;
            const toneStyle = getToneClasses(st.tone);
            return (
              <li key={st.id}>
                <button
                  type="button"
                  onClick={() => {
                    setCreating(false);
                    setSelectedId(st.id);
                  }}
                  className={`w-full text-left px-5 py-3.5 transition-colors flex items-center justify-between gap-3 ${
                    active ? 'bg-[#F2F7F4]' : 'hover:bg-[#FAFBF9]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${toneStyle.swatch}`}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-medium text-[#141A16] truncate">
                        {st.shortLabel}
                      </span>
                    </div>
                    <p className="text-xs text-[#5C6660] mt-0.5 pl-4 truncate">
                      {st.autoSend ? 'Disparo automático ativo' : 'Apenas altera status'}
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      {/* Editor do template selecionado */}
      <section className="lg:col-span-8 rounded-xl bg-white border border-[#E2E6E3] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#ECEFED]">
          <div>
            <h2 className="text-lg font-semibold text-[#141A16]">
              {creating ? 'Criar novo botão de status' : `Configurar "${selected?.shortLabel}"`}
            </h2>
            <p className="text-sm text-[#5C6660] mt-0.5">
              Defina o texto que será enviado automaticamente no WhatsApp quando este botão for acionado.
            </p>
          </div>

          {!creating && selected && !selected.isDefault && (
            <button
              type="button"
              onClick={async () => {
                const ok = await onDeleteStatus(selected.id);
                if (ok && statuses[0]) setSelectedId(statuses[0].id);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg border border-red-200 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Excluir botão
            </button>
          )}
        </div>

        <form onSubmit={handleSave} className="pt-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
                Nome completo da etapa
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Ex.: Saiu para entrega expressa"
                className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3 py-2 text-sm text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
                Rótulo do botão
              </label>
              <input
                type="text"
                value={shortLabel}
                onChange={(e) => setShortLabel(e.target.value)}
                placeholder="Ex.: Saindo p/ entrega"
                className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3 py-2 text-sm text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 py-3 border-y border-[#ECEFED]">
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoSend}
                onChange={(e) => setAutoSend(e.target.checked)}
                className="w-4 h-4 rounded accent-[#128C4A]"
              />
              <span className="text-sm font-medium text-[#141A16]">
                Enviar WhatsApp automaticamente ao clicar neste botão
              </span>
            </label>

            <div className="flex items-center gap-1.5">
              {TONE_OPTIONS.map((opt) => {
                const st = getToneClasses(opt.value);
                const selectedTone = tone === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTone(opt.value)}
                    title={opt.label}
                    aria-label={`Cor ${opt.label}`}
                    className={`w-6 h-6 rounded-full transition-transform ${st.swatch} ${
                      selectedTone
                        ? 'ring-2 ring-offset-2 ring-[#141A16] scale-105'
                        : 'opacity-70 hover:opacity-100'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-[#4B554F]">
                Modelo de mensagem automática
              </label>
              <span className="text-xs text-[#6B756F]">
                Clique para inserir um campo dinâmico
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {TEMPLATE_VARIABLES.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => insertVar(v.key)}
                  title={v.desc}
                  className="px-2.5 py-1 text-xs font-mono text-[#2A332D] bg-[#F2F4F2] hover:bg-[#E4EAE5] rounded-md transition-colors"
                >
                  {v.key}
                </button>
              ))}
            </div>

            <textarea
              rows={5}
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
              placeholder="Escreva a mensagem que o cliente vai receber..."
              className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3.5 py-2.5 text-sm text-[#141A16] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A] resize-y"
            />
          </div>

          {/* Prévia fiel ao balão do WhatsApp */}
          <div className="rounded-xl bg-[#EAE6DF] p-5">
            <p className="text-xs font-medium text-[#544E46] mb-3">
              Prévia da mensagem no WhatsApp
            </p>
            <div className="max-w-md ml-auto rounded-xl rounded-tr-sm bg-[#D9FDD3] px-4 py-2.5 shadow-xs">
              <p className="text-sm text-[#111B21] whitespace-pre-wrap leading-relaxed">
                {previewText || 'Digite o modelo acima para visualizar.'}
              </p>
              <p className="text-[11px] text-[#556B52] text-right mt-1 font-mono tabular-nums">
                {new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} ✓✓
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            {creating && (
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="px-4 py-2 text-sm font-medium text-[#4B554F] hover:text-[#141A16] hover:bg-[#F2F4F2] rounded-lg transition-colors"
              >
                Cancelar
              </button>
            )}
            <button
              type="submit"
              disabled={saving || !label.trim()}
              className="px-5 py-2 text-sm font-medium text-white bg-[#128C4A] hover:bg-[#0E703B] rounded-lg transition-colors disabled:opacity-50"
            >
              {saving ? 'Salvando...' : creating ? 'Criar botão' : 'Salvar mensagem'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
