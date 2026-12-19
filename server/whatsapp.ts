import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { Boom } from '@hapi/boom';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
  type WASocket,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import type { WhatsAppState } from '../src/types.ts';
import { getDataRoot, getStore, normalizePhoneDigits } from './store.ts';

const AUTH_DIR = path.resolve(getDataRoot(), 'whatsapp_auth');
const logger = pino({ level: 'silent' });

function ensureAuthDir(): string {
  const resolved = path.resolve(getDataRoot(), 'whatsapp_auth');
  if (!resolved.startsWith(getDataRoot() + path.sep)) {
    throw new Error('Diretório de sessão inválido');
  }
  if (!fs.existsSync(resolved)) {
    fs.mkdirSync(resolved, { recursive: true });
  }
  return resolved;
}

function clearAuthDir(): void {
  const resolved = path.resolve(getDataRoot(), 'whatsapp_auth');
  if (!resolved.startsWith(getDataRoot() + path.sep)) return;
  if (fs.existsSync(resolved)) {
    fs.rmSync(resolved, { recursive: true, force: true });
  }
}

function hasCredentialsOnDisk(): boolean {
  const credsPath = path.resolve(AUTH_DIR, 'creds.json');
  if (!fs.existsSync(credsPath)) return false;
  try {
    const raw = fs.readFileSync(credsPath, 'utf8');
    const parsed = JSON.parse(raw) as { registered?: boolean; me?: { id?: string } };
    return Boolean(parsed?.me?.id || parsed?.registered);
  } catch {
    return false;
  }
}

function extractPhoneFromJid(jid: string | undefined): string | null {
  if (!jid) return null;
  const beforeColon = jid.split('@')[0]?.split(':')[0] || '';
  const digits = beforeColon.replace(/\D/g, '');
  return digits || null;
}

function formatPairingCode(code: string): string {
  const clean = String(code || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  }
  return clean;
}

class WhatsAppManager extends EventEmitter {
  private socket: WASocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private countdownTimer: NodeJS.Timeout | null = null;
  private keepAliveGuard: NodeJS.Timeout | null = null;
  private isStarting = false;
  private manualPause = false;
  private generationId = 0;
  private pendingPairingPhone: string | null = null;
  private pairingRequestedForGen = -1;

  private state: WhatsAppState = {
    phase: 'disconnected',
    mode: null,
    qrDataUrl: null,
    pairingCode: null,
    pairingPhone: null,
    connectedPhone: null,
    connectedName: null,
    connectedAt: null,
    hasSavedSession: hasCredentialsOnDisk(),
    reconnectAttempt: 0,
    nextReconnectInSec: null,
    lastError: null,
    lastEventAt: new Date().toISOString(),
    keepAliveActive: false,
  };

  public getState(): WhatsAppState {
    return {
      ...this.state,
      hasSavedSession: hasCredentialsOnDisk(),
    };
  }

  private setState(patch: Partial<WhatsAppState>): void {
    this.state = {
      ...this.state,
      ...patch,
      hasSavedSession: hasCredentialsOnDisk(),
      lastEventAt: new Date().toISOString(),
    };
    this.emit('state', this.getState());
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  private destroyCurrentSocket(): void {
    const sock = this.socket;
    this.socket = null;
    if (sock) {
      try {
        sock.ev.removeAllListeners('connection.update');
        sock.ev.removeAllListeners('creds.update');
        sock.end(new Error('Reiniciando sessão WhatsApp'));
      } catch {
        // Ignora erro ao encerrar socket antigo
      }
    }
  }

  public startKeepAliveWatchdog(): void {
    if (this.keepAliveGuard) return;
    this.keepAliveGuard = setInterval(() => {
      const { autoReconnect } = getStore().settings;
      if (!autoReconnect || this.manualPause) return;
      if (
        this.state.phase === 'disconnected' &&
        hasCredentialsOnDisk() &&
        !this.isStarting &&
        !this.reconnectTimer
      ) {
        void this.startSocket({ mode: 'qr', resetAuth: false });
      }
    }, 30_000);
    this.setState({ keepAliveActive: true });
  }

  public async bootstrapIfConfigured(): Promise<void> {
    this.startKeepAliveWatchdog();
    const { autoStartSession } = getStore().settings;
    if (autoStartSession && hasCredentialsOnDisk()) {
      await this.startSocket({ mode: 'qr', resetAuth: false });
    }
  }

  public async connectWithQr(resetExisting = false): Promise<WhatsAppState> {
    this.manualPause = false;
    this.pendingPairingPhone = null;
    this.clearTimers();
    const shouldReset = resetExisting || !hasCredentialsOnDisk();
    await this.startSocket({ mode: 'qr', resetAuth: shouldReset });
    return this.getState();
  }

  public async connectWithPhone(rawPhone: string): Promise<WhatsAppState> {
    const defaultCc = getStore().settings.defaultCountryCode;
    const digits = normalizePhoneDigits(rawPhone, defaultCc);
    if (digits.length < 10 || digits.length > 15) {
      throw new Error('Informe um número válido com DDI e DDD (ex.: 5511999999999).');
    }
    this.manualPause = false;
    this.pendingPairingPhone = digits;
    this.clearTimers();

    // Para gerar código de pareamento com segurança, sempre iniciamos uma sessão limpa
    await this.startSocket({ mode: 'phone', resetAuth: true, pairingPhone: digits });
    return this.getState();
  }

  public async reconnectNow(): Promise<WhatsAppState> {
    this.manualPause = false;
    this.pendingPairingPhone = null;
    this.clearTimers();
    await this.startSocket({ mode: this.state.mode || 'qr', resetAuth: false });
    return this.getState();
  }

  public async disconnect(logout = false): Promise<WhatsAppState> {
    this.manualPause = true;
    this.pendingPairingPhone = null;
    this.generationId += 1;
    this.clearTimers();

    const sock = this.socket;
    this.socket = null;

    if (logout && sock) {
      try {
        await sock.logout();
      } catch {
        // Segue limpando credenciais locais
      }
    } else if (sock) {
      try {
        sock.ev.removeAllListeners('connection.update');
        sock.ev.removeAllListeners('creds.update');
        sock.end(new Error('Desconectado pelo usuário'));
      } catch {
        // Ignora
      }
    }

    if (logout) {
      clearAuthDir();
    }

    this.setState({
      phase: 'disconnected',
      mode: null,
      qrDataUrl: null,
      pairingCode: null,
      pairingPhone: null,
      connectedPhone: null,
      connectedName: null,
      connectedAt: null,
      reconnectAttempt: 0,
      nextReconnectInSec: null,
      lastError: null,
    });
    return this.getState();
  }

  private scheduleReconnect(reason: string): void {
    const { autoReconnect } = getStore().settings;
    if (!autoReconnect || this.manualPause) {
      this.setState({
        phase: 'disconnected',
        nextReconnectInSec: null,
        lastError: reason,
      });
      return;
    }

    this.clearTimers();
    const attempt = this.state.reconnectAttempt + 1;
    const delaySec = Math.min(30, Math.round(Math.pow(1.6, Math.min(attempt, 6)) * 2));
    let remaining = delaySec;

    this.setState({
      phase: 'reconnecting',
      reconnectAttempt: attempt,
      nextReconnectInSec: remaining,
      lastError: reason,
      qrDataUrl: null,
    });

    this.countdownTimer = setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        this.setState({ nextReconnectInSec: remaining });
      } else if (this.countdownTimer) {
        clearInterval(this.countdownTimer);
        this.countdownTimer = null;
      }
    }, 1000);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.manualPause) return;
      void this.startSocket({
        mode: this.state.mode || 'qr',
        resetAuth: false,
        pairingPhone: this.pendingPairingPhone || undefined,
      });
    }, delaySec * 1000);
  }

  private async requestPairingSafely(sock: WASocket, gen: number, phone: string): Promise<void> {
    if (this.pairingRequestedForGen === gen || gen !== this.generationId) return;
    this.pairingRequestedForGen = gen;
    try {
      await new Promise((resolve) => setTimeout(resolve, 600));
      if (gen !== this.generationId || !this.socket) return;
      const rawCode = await sock.requestPairingCode(phone);
      const formatted = formatPairingCode(rawCode);
      this.setState({
        phase: 'pairing_ready',
        mode: 'phone',
        pairingCode: formatted,
        pairingPhone: phone,
        qrDataUrl: null,
        lastError: null,
      });
    } catch (err) {
      this.pairingRequestedForGen = -1;
      const message =
        err instanceof Error ? err.message : 'Não foi possível gerar o código de pareamento.';
      this.setState({
        phase: 'error',
        lastError: `Erro ao solicitar código para o número: ${message}`,
      });
    }
  }

  private async startSocket(options: {
    mode: 'qr' | 'phone';
    resetAuth: boolean;
    pairingPhone?: string;
  }): Promise<void> {
    if (this.isStarting) return;
    this.isStarting = true;
    const gen = ++this.generationId;
    this.pairingRequestedForGen = -1;

    try {
      this.destroyCurrentSocket();
      if (options.resetAuth) {
        clearAuthDir();
      }
      const authPath = ensureAuthDir();
      this.setState({
        phase: 'connecting',
        mode: options.mode,
        qrDataUrl: null,
        pairingCode: options.mode === 'phone' ? null : this.state.pairingCode,
        pairingPhone: options.pairingPhone || null,
        nextReconnectInSec: null,
        lastError: null,
      });

      const { state: authState, saveCreds } = await useMultiFileAuthState(authPath);

      let version: [number, number, number] | undefined;
      try {
        const latest = await Promise.race([
          fetchLatestBaileysVersion(),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('timeout')), 4500)
          ),
        ]);
        version = latest.version;
      } catch {
        // Fallback automático para a versão padrão embutida do Baileys
      }

      if (gen !== this.generationId) {
        return;
      }

      const sock = makeWASocket({
        version,
        auth: {
          creds: authState.creds,
          keys: makeCacheableSignalKeyStore(authState.keys, logger),
        },
        logger,
        browser: Browsers.ubuntu('RotaZap'),
        printQRInTerminal: false,
        syncFullHistory: false,
        markOnlineOnConnect: true,
        keepAliveIntervalMs: 25_000,
        connectTimeoutMs: 25_000,
        defaultQueryTimeoutMs: 25_000,
        generateHighQualityLinkPreview: false,
      });

      this.socket = sock;

      sock.ev.on('creds.update', async () => {
        try {
          await saveCreds();
        } catch {
          // Mantém servidor estável
        }
      });

      sock.ev.on('connection.update', async (update) => {
        if (gen !== this.generationId) return;
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          if (options.mode === 'phone' && options.pairingPhone && !authState.creds.registered) {
            void this.requestPairingSafely(sock, gen, options.pairingPhone);
          } else {
            try {
              const dataUrl = await QRCode.toDataURL(qr, {
                margin: 2,
                width: 320,
                color: {
                  dark: '#141A16',
                  light: '#FFFFFF',
                },
              });
              this.setState({
                phase: 'qr_ready',
                mode: 'qr',
                qrDataUrl: dataUrl,
                pairingCode: null,
                lastError: null,
              });
            } catch {
              this.setState({
                phase: 'error',
                lastError: 'Falha ao renderizar o QR Code. Tente gerar novamente.',
              });
            }
          }
        }

        if (connection === 'open') {
          this.clearTimers();
          this.pendingPairingPhone = null;
          const phone = extractPhoneFromJid(sock.user?.id);
          const name = sock.user?.name || null;
          this.setState({
            phase: 'connected',
            qrDataUrl: null,
            pairingCode: null,
            pairingPhone: null,
            connectedPhone: phone,
            connectedName: name,
            connectedAt: new Date().toISOString(),
            reconnectAttempt: 0,
            nextReconnectInSec: null,
            lastError: null,
          });
        }

        if (connection === 'close') {
          const statusCode = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode;
          const rawReason = lastDisconnect?.error?.message || 'Conexão encerrada';

          if (statusCode === DisconnectReason.loggedOut) {
            clearAuthDir();
            this.pendingPairingPhone = null;
            this.socket = null;
            this.setState({
              phase: 'disconnected',
              qrDataUrl: null,
              pairingCode: null,
              pairingPhone: null,
              connectedPhone: null,
              connectedName: null,
              connectedAt: null,
              reconnectAttempt: 0,
              nextReconnectInSec: null,
              lastError: 'Sessão encerrada no celular. Conecte novamente via QR Code ou número.',
            });
            return;
          }

          if (statusCode === DisconnectReason.connectionReplaced) {
            this.socket = null;
            this.setState({
              phase: 'disconnected',
              connectedPhone: null,
              connectedName: null,
              connectedAt: null,
              lastError: 'Esta sessão foi substituída por outro acesso.',
            });
            return;
          }

          // Erro 515 (restartRequired) ocorre normalmente logo após ler o QR/código
          if (statusCode === DisconnectReason.restartRequired) {
            this.socket = null;
            setTimeout(() => {
              if (!this.manualPause && gen === this.generationId) {
                void this.startSocket({ mode: options.mode, resetAuth: false });
              }
            }, 400);
            return;
          }

          const friendlyError =
            statusCode === 408
              ? 'Tempo limite ao conectar aos servidores do WhatsApp.'
              : statusCode === 403
                ? 'Acesso recusado temporariamente pelo WhatsApp.'
                : `Conexão perdida (${rawReason}).`;

          this.socket = null;
          this.scheduleReconnect(friendlyError);
        }
      });

      // Para modo número de telefone, tenta solicitar também caso o QR demore
      if (options.mode === 'phone' && options.pairingPhone && !authState.creds.registered) {
        setTimeout(() => {
          if (
            gen === this.generationId &&
            this.socket === sock &&
            this.pairingRequestedForGen !== gen &&
            this.state.phase === 'connecting'
          ) {
            void this.requestPairingSafely(sock, gen, options.pairingPhone!);
          }
        }, 2800);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido ao iniciar WhatsApp.';
      this.scheduleReconnect(`Falha ao iniciar conexão: ${msg}`);
    } finally {
      this.isStarting = false;
    }
  }

  public isConnected(): boolean {
    return this.state.phase === 'connected' && this.socket !== null;
  }

  public async sendTextMessage(
    rawPhone: string,
    text: string
  ): Promise<{ messageId: string | null; targetJid: string }> {
    if (!this.socket || this.state.phase !== 'connected') {
      throw new Error('WhatsApp não está conectado no momento.');
    }

    const defaultCc = getStore().settings.defaultCountryCode;
    const digits = normalizePhoneDigits(rawPhone, defaultCc);
    if (digits.length < 10) {
      throw new Error('Número de telefone inválido para envio.');
    }

    let targetJid = `${digits}@s.whatsapp.net`;
    try {
      const lookup = await this.socket.onWhatsApp(digits);
      if (Array.isArray(lookup) && lookup.length > 0) {
        const match = lookup.find((item) => item?.exists);
        if (match?.jid) {
          targetJid = match.jid;
        }
      }
    } catch {
      // Caso a consulta rápida falhe, tenta o JID padrão
    }

    const sent = await this.socket.sendMessage(targetJid, { text });
    return {
      messageId: sent?.key?.id || null,
      targetJid,
    };
  }
}

export const whatsappManager = new WhatsAppManager();
