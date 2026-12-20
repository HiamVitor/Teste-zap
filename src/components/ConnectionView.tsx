import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Loader2,
  LogOut,
  Power,
  QrCode,
  RefreshCw,
  Send,
  Smartphone,
  Wifi,
} from 'lucide-react';
import { formatDateTime, formatPhone, getPhaseMeta } from '../lib/format.ts';
import type { AppSettings, WhatsAppState } from '../types.ts';

interface ConnectionViewProps {
  whatsapp: WhatsAppState;
  settings: AppSettings;
  isStaticMode: boolean;
  apiBaseUrl: string;
  cloudUserEmail: string | null;
  cloudRelayConnected: boolean;
  cloudRelayPhone: string;
  onSignInCloud: () => Promise<void>;
  onSignOutCloud: () => Promise<void>;
  onSaveApiBaseUrl: (url: string) => Promise<void>;
  onConnectQr: (reset?: boolean) => Promise<void>;
  onConnectPhone: (phone: string) => Promise<void>;
  onReconnect: () => Promise<void>;
  onDisconnect: (logout: boolean) => Promise<void>;
  onTestSend: (phone: string, message: string) => Promise<boolean>;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

export function ConnectionView({
  whatsapp,
  settings,
  isStaticMode,
  apiBaseUrl,
  cloudUserEmail,
  cloudRelayConnected,
  cloudRelayPhone,
  onSignInCloud,
  onSignOutCloud,
  onSaveApiBaseUrl,
  onConnectQr,
  onConnectPhone,
  onReconnect,
  onDisconnect,
  onTestSend,
  onUpdateSettings,
}: ConnectionViewProps) {
  const [method, setMethod] = useState<'qr' | 'phone'>(
    whatsapp.mode === 'phone' ? 'phone' : 'qr'
  );
  const [pairingInput, setPairingInput] = useState(whatsapp.pairingPhone || '');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [testPhone, setTestPhone] = useState('');
  const [testMessage, setTestMessage] = useState(
    `Olá! Teste do ${settings.businessName}: seu WhatsApp está conectado e pronto para enviar avisos automáticos.`
  );
  const [sendingTest, setSendingTest] = useState(false);

  const [businessName, setBusinessName] = useState(settings.businessName);
  const [defaultCc, setDefaultCc] = useState(settings.defaultCountryCode);
  const [savingSettings, setSavingSettings] = useState(false);
  const [serverInput, setServerInput] = useState(apiBaseUrl);

  useEffect(() => {
    setBusinessName(settings.businessName);
    setDefaultCc(settings.defaultCountryCode);
  }, [settings.businessName, settings.defaultCountryCode]);

  useEffect(() => {
    setServerInput(apiBaseUrl);
  }, [apiBaseUrl]);

  const phaseMeta = getPhaseMeta(whatsapp.phase);
  const isConnected = whatsapp.phase === 'connected';
  const isConnecting =
    whatsapp.phase === 'connecting' || whatsapp.phase === 'reconnecting';

  async function runAction(key: string, fn: () => Promise<void>) {
    setBusyAction(key);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopyCode() {
    if (!whatsapp.pairingCode) return;
    try {
      await navigator.clipboard.writeText(whatsapp.pairingCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Silencioso caso iframe bloqueie clipboard
    }
  }

  async function handleSendTest(e: React.FormEvent) {
    e.preventDefault();
    if (!testPhone.trim()) return;
    setSendingTest(true);
    try {
      await onTestSend(testPhone.trim(), testMessage.trim());
    } finally {
      setSendingTest(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await onUpdateSettings({
        businessName: businessName.trim() || 'RotaZap Entregas',
        defaultCountryCode: defaultCc.replace(/\D/g, '') || '55',
      });
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Coluna principal de conexão */}
      <section className="xl:col-span-7 rounded-xl bg-white border border-[#E2E6E3] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#ECEFED]">
          <div>
            <div className="flex items-center gap-2.5">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${phaseMeta.dotClass}`}
                aria-hidden="true"
              />
              <h2 className="text-lg font-semibold text-[#141A16]">{phaseMeta.label}</h2>
            </div>
            <p className="text-sm text-[#5C6660] mt-1">
              {isConnected
                ? `Aparelho conectado como ${whatsapp.connectedName || 'WhatsApp'} · ${formatPhone(whatsapp.connectedPhone)}`
                : whatsapp.phase === 'reconnecting' && whatsapp.nextReconnectInSec !== null
                  ? `Tentativa ${whatsapp.reconnectAttempt} — próxima tentativa automática em ${whatsapp.nextReconnectInSec}s.`
                  : 'Conecte por QR Code ou usando um código de 8 dígitos direto no número do WhatsApp.'}
            </p>
          </div>

          {isConnected ? (
            <button
              type="button"
              onClick={() => runAction('logout', () => onDisconnect(true))}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              {busyAction === 'logout' ? 'Desvinculando...' : 'Desvincular aparelho'}
            </button>
          ) : whatsapp.hasSavedSession ? (
            <button
              type="button"
              onClick={() => runAction('reconnect', onReconnect)}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#128C4A] hover:bg-[#0E703B] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'reconnect' ? 'animate-spin' : ''}`} />
              Restaurar sessão salva
            </button>
          ) : null}
        </div>

        {isStaticMode && (
          <div className="mt-5 rounded-lg bg-[#FFFBF2] border border-[#F0DFB6] p-4 space-y-3">
            <div className="text-sm text-[#6B4E0C] space-y-1">
              <p className="font-semibold">Modo navegador (sem servidor Node.js detectado)</p>
              <p>
                No GitHub Pages o site roda apenas no navegador, sem manter o WhatsApp conectado em segundo plano. Enquanto estiver aqui, você ainda pode clicar nos status para abrir o WhatsApp com a mensagem pronta.
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction('saveServer', () => onSaveApiBaseUrl(serverInput));
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <input
                type="url"
                value={serverInput}
                onChange={(e) => setServerInput(e.target.value)}
                placeholder="https://seu-servidor.exemplo.com"
                className="flex-1 rounded-lg border border-[#E2CFA0] bg-white px-3 py-2 text-sm font-mono text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A]"
              />
              <button
                type="submit"
                disabled={busyAction !== null}
                className="px-4 py-2 text-xs font-medium text-white bg-[#141A16] hover:bg-[#232D27] rounded-lg transition-colors whitespace-nowrap"
              >
                {busyAction === 'saveServer' ? 'Testando...' : 'Conectar servidor'}
              </button>
            </form>
          </div>
        )}

        {whatsapp.lastError && (
          <div className="mt-5 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
            {whatsapp.lastError}
          </div>
        )}

        {isConnected ? (
          <div className="pt-6 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pb-6 border-b border-[#ECEFED]">
              <div>
                <p className="text-xs text-[#5C6660]">Número conectado</p>
                <p className="text-sm font-mono font-medium text-[#141A16] tabular-nums mt-1">
                  {formatPhone(whatsapp.connectedPhone)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5C6660]">Conectado desde</p>
                <p className="text-sm font-mono font-medium text-[#141A16] tabular-nums mt-1">
                  {formatDateTime(whatsapp.connectedAt)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5C6660]">Reconexão automática</p>
                <p className="text-sm font-medium text-[#0E703B] mt-1">
                  {settings.autoReconnect ? 'Ativa em segundo plano' : 'Desativada'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => runAction('reconnect', onReconnect)}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#141A16] bg-[#F2F4F2] hover:bg-[#E7EBE8] rounded-lg transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 ${busyAction === 'reconnect' ? 'animate-spin' : ''}`} />
                Reiniciar conexão
              </button>
              <button
                type="button"
                onClick={() => runAction('pause', () => onDisconnect(false))}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#4B554F] bg-white border border-[#D4DBD6] hover:bg-[#F7F8F7] rounded-lg transition-colors whitespace-nowrap"
              >
                <Power className="w-4 h-4" />
                Pausar (manter sessão)
              </button>
            </div>
          </div>
        ) : (
          <div className="pt-6 space-y-6">
            {/* Seletor de método: QR Code ou Número */}
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F1F3F1]">
              <button
                type="button"
                onClick={() => setMethod('qr')}
                className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  method === 'qr'
                    ? 'bg-white text-[#141A16] shadow-xs'
                    : 'text-[#5C6660] hover:text-[#141A16]'
                }`}
              >
                <QrCode className="w-4 h-4" />
                Conectar por QR Code
              </button>
              <button
                type="button"
                onClick={() => setMethod('phone')}
                className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  method === 'phone'
                    ? 'bg-white text-[#141A16] shadow-xs'
                    : 'text-[#5C6660] hover:text-[#141A16]'
                }`}
              >
                <Smartphone className="w-4 h-4" />
                Conectar por número
              </button>
            </div>

            {method === 'qr' ? (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-5 flex flex-col items-center justify-center rounded-xl border border-[#E2E6E3] bg-[#FAFBF9] p-5 min-h-[268px]">
                  {whatsapp.qrDataUrl ? (
                    <img
                      src={whatsapp.qrDataUrl}
                      alt="QR Code para conectar o WhatsApp"
                      className="w-56 h-56 rounded-lg bg-white p-2 border border-[#E2E6E3]"
                    />
                  ) : isConnecting && whatsapp.mode === 'qr' ? (
                    <div className="flex flex-col items-center gap-3 text-center">
                      <Loader2 className="w-8 h-8 text-[#128C4A] animate-spin" />
                      <p className="text-sm font-medium text-[#2A332D]">
                        Gerando QR Code...
                      </p>
                      <p className="text-xs text-[#5C6660]">
                        Aguardando resposta do WhatsApp
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-3 text-center">
                      <QrCode className="w-12 h-12 text-[#AEB8B1]" strokeWidth={1.5} />
                      <p className="text-sm text-[#4B554F] max-w-[200px]">
                        Clique abaixo para gerar um QR Code e escanear com o celular.
                      </p>
                    </div>
                  )}
                </div>

                <div className="md:col-span-7 space-y-4">
                  <ol className="space-y-2.5 text-sm text-[#2A332D] list-decimal list-inside">
                    <li>Abra o WhatsApp no seu celular.</li>
                    <li>
                      Toque em <span className="font-semibold">Configurações</span> (ou menu{' '}
                      <span className="font-semibold">⋮</span>) e escolha{' '}
                      <span className="font-semibold">Dispositivos conectados</span>.
                    </li>
                    <li>
                      Toque em <span className="font-semibold">Conectar dispositivo</span> e aponte a câmera para o QR Code.
                    </li>
                  </ol>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => runAction('qr', () => onConnectQr(true))}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#128C4A] hover:bg-[#0E703B] rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
                    >
                      <QrCode className="w-4 h-4" />
                      {busyAction === 'qr'
                        ? 'Gerando...'
                        : whatsapp.qrDataUrl
                          ? 'Atualizar QR Code'
                          : 'Gerar QR Code'}
                    </button>

                    {(whatsapp.qrDataUrl || isConnecting) && (
                      <button
                        type="button"
                        onClick={() => runAction('cancel', () => onDisconnect(false))}
                        disabled={busyAction !== null}
                        className="px-4 py-2.5 text-sm font-medium text-[#4B554F] hover:text-[#141A16] hover:bg-[#F2F4F2] rounded-lg transition-colors whitespace-nowrap"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!pairingInput.trim()) return;
                    void runAction('phone', () => onConnectPhone(pairingInput.trim()));
                  }}
                  className="flex flex-col sm:flex-row gap-3"
                >
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
                      Número do WhatsApp (com DDI e DDD)
                    </label>
                    <input
                      type="tel"
                      value={pairingInput}
                      onChange={(e) => setPairingInput(e.target.value)}
                      placeholder="Ex.: 5511999998888"
                      className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3.5 py-2.5 text-sm font-mono text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A]"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={busyAction !== null || pairingInput.replace(/\D/g, '').length < 10}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#128C4A] hover:bg-[#0E703B] rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
                    >
                      {busyAction === 'phone' || (isConnecting && whatsapp.mode === 'phone') ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Wifi className="w-4 h-4" />
                      )}
                      Gerar código
                    </button>
                  </div>
                </form>

                {whatsapp.pairingCode ? (
                  <div className="rounded-xl border border-[#CBE5D6] bg-[#F3FAF6] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-[#0E703B]">
                          Código de pareamento para {formatPhone(whatsapp.pairingPhone)}
                        </p>
                        <p className="font-mono text-3xl sm:text-4xl font-semibold tracking-[0.18em] text-[#141A16] mt-1.5 tabular-nums">
                          {whatsapp.pairingCode}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#0E703B] bg-white border border-[#BBDDC9] hover:bg-[#EBF6EF] rounded-lg transition-colors whitespace-nowrap"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copiar código
                          </>
                        )}
                      </button>
                    </div>

                    <ol className="space-y-1.5 text-sm text-[#2A332D] list-decimal list-inside pt-3 border-t border-[#D8EBDF]">
                      <li>No WhatsApp do celular, abra <span className="font-semibold">Dispositivos conectados</span>.</li>
                      <li>Toque em <span className="font-semibold">Conectar dispositivo</span>.</li>
                      <li>
                        Escolha <span className="font-semibold">Conectar com número de telefone</span> e digite o código acima.
                      </li>
                    </ol>
                  </div>
                ) : (
                  <p className="text-sm text-[#5C6660]">
                    Ideal quando você está no mesmo celular ou sem câmera disponível: o WhatsApp gera um código de 8 caracteres para vincular diretamente pelo seu número.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Coluna lateral: sincronização em nuvem + teste de envio + persistência */}
      <div className="xl:col-span-5 space-y-6">
        <section className="rounded-xl bg-white border border-[#E2E6E3] p-6">
          <h3 className="text-base font-semibold text-[#141A16]">
            Sincronizar todos os sites
          </h3>
          <p className="text-sm text-[#5C6660] mt-1">
            Entre com a mesma conta Google aqui e no GitHub Pages: qualquer mudança de botão feita em outro site dispara a mensagem pelo WhatsApp que estiver conectado.
          </p>

          {cloudUserEmail ? (
            <div className="mt-4 space-y-3">
              <div className="rounded-lg bg-[#F3FAF6] border border-[#CBE5D6] px-3.5 py-2.5 text-sm">
                <p className="font-medium text-[#0E703B]">Nuvem conectada</p>
                <p className="text-xs text-[#2A332D] mt-0.5 truncate">{cloudUserEmail}</p>
                <p className="text-xs text-[#4B554F] mt-1">
                  {cloudRelayConnected
                    ? `WhatsApp ponte ativo${cloudRelayPhone ? ` (${formatPhone(cloudRelayPhone)})` : ''}`
                    : 'Aguardando um aparelho com WhatsApp conectado'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void runAction('switchCloud', async () => {
                    await onSignOutCloud();
                    await onSignInCloud();
                  })}
                  disabled={busyAction !== null}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-[#128C4A] hover:bg-[#0E703B] rounded-lg transition-colors whitespace-nowrap"
                >
                  Trocar conta
                </button>
                <button
                  type="button"
                  onClick={() => void runAction('signOutCloud', onSignOutCloud)}
                  disabled={busyAction !== null}
                  className="px-3.5 py-2 text-xs font-medium text-[#4B554F] bg-[#F2F4F2] hover:bg-[#E5EAE6] rounded-lg transition-colors whitespace-nowrap"
                >
                  Sair da sincronização
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void runAction('signInCloud', onSignInCloud)}
              disabled={busyAction !== null}
              className="mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#128C4A] hover:bg-[#0E703B] rounded-lg transition-colors disabled:opacity-60"
            >
              {busyAction === 'signInCloud' ? 'Conectando...' : 'Entrar com Google e sincronizar'}
            </button>
          )}
        </section>

        <section className="rounded-xl bg-white border border-[#E2E6E3] p-6">
          <h3 className="text-base font-semibold text-[#141A16]">Teste rápido de envio</h3>
          <p className="text-sm text-[#5C6660] mt-1">
            Envie uma mensagem avulsa para confirmar que o disparo automático está chegando corretamente.
          </p>

          <form onSubmit={handleSendTest} className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
                Número de destino
              </label>
              <input
                type="tel"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="Ex.: 11999998888"
                className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3 py-2 text-sm font-mono text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
                Mensagem de teste
              </label>
              <textarea
                rows={3}
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3 py-2 text-sm text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A] resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={sendingTest || !isConnected || testPhone.replace(/\D/g, '').length < 10}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#141A16] hover:bg-[#232D27] rounded-lg transition-colors disabled:opacity-45"
            >
              <Send className="w-4 h-4" />
              {sendingTest
                ? 'Enviando teste...'
                : isConnected
                  ? 'Enviar mensagem de teste'
                  : 'Conecte o WhatsApp para testar'}
            </button>
          </form>
        </section>

        <section className="rounded-xl bg-white border border-[#E2E6E3] p-6">
          <h3 className="text-base font-semibold text-[#141A16]">
            Conexão contínua e empresa
          </h3>
          <p className="text-sm text-[#5C6660] mt-1">
            Mantém a sessão salva no servidor e reconecta automaticamente se a rede oscilar.
          </p>

          <div className="mt-4 space-y-3 pb-4 border-b border-[#ECEFED]">
            <label className="flex items-start justify-between gap-4 cursor-pointer select-none">
              <div>
                <p className="text-sm font-medium text-[#141A16]">
                  Manter WhatsApp conectado
                </p>
                <p className="text-xs text-[#5C6660]">
                  Reconecta sozinho em caso de queda ou reinício de rede
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.autoReconnect}
                onChange={(e) => void onUpdateSettings({ autoReconnect: e.target.checked })}
                className="w-4 h-4 mt-1 rounded accent-[#128C4A] shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer select-none">
              <div>
                <p className="text-sm font-medium text-[#141A16]">
                  Restaurar sessão ao iniciar
                </p>
                <p className="text-xs text-[#5C6660]">
                  Reabre a conexão salva sempre que o servidor ligar
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.autoStartSession}
                onChange={(e) => void onUpdateSettings({ autoStartSession: e.target.checked })}
                className="w-4 h-4 mt-1 rounded accent-[#128C4A] shrink-0"
              />
            </label>
          </div>

          <form onSubmit={handleSaveSettings} className="mt-4 space-y-3.5">
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
                  Nome da empresa ({'{empresa}'})
                </label>
                <input
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3 py-2 text-sm text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4B554F] mb-1.5">
                  DDI padrão
                </label>
                <input
                  type="text"
                  value={defaultCc}
                  onChange={(e) => setDefaultCc(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="w-full rounded-lg border border-[#D4DBD6] bg-white px-3 py-2 text-sm font-mono text-[#141A16] focus:outline-none focus:ring-2 focus:ring-[#128C4A]/25 focus:border-[#128C4A]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="px-4 py-2 text-sm font-medium text-[#141A16] bg-[#F2F4F2] hover:bg-[#E5EAE6] rounded-lg transition-colors"
            >
              {savingSettings ? 'Salvando...' : 'Salvar configurações'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
