/**
 * Web Serial API transport for Arduino solar-tracker.ino (9600 baud JSON lines).
 */
export class SerialManager {
  constructor({ onData, onStatus, onError, onDisconnect } = {}) {
    this.port = null;
    this.reader = null;
    this.writer = null;
    this.isConnected = false;
    this._keepReading = false;
    this.onData = onData || (() => {});
    this.onStatus = onStatus || (() => {});
    this.onError = onError || (() => {});
    this.onDisconnect = onDisconnect || (() => {});
  }

  static isSupported() {
    return typeof navigator !== 'undefined' && 'serial' in navigator;
  }

  async connect(baudRate = 9600) {
    if (!SerialManager.isSupported()) {
      const err = new Error('Web Serial API is not supported in this browser.');
      err.code = 'UNSUPPORTED';
      throw err;
    }

    const port = await navigator.serial.requestPort();
    await port.open({ baudRate });

    this.port = port;
    this.isConnected = true;
    this._keepReading = true;

    const encoder = new TextEncoderStream();
    this._writableClosed = encoder.readable.pipeTo(port.writable);
    this.writer = encoder.writable.getWriter();

    const decoder = new TextDecoderStream();
    this._readableClosed = port.readable.pipeTo(decoder.writable);
    this.reader = decoder.readable.getReader();

    this.onStatus(`USB serial connected (${baudRate} baud).`);
    this._readLoop();
    return true;
  }

  async _readLoop() {
    let buffer = '';
    while (this.port && this._keepReading) {
      try {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (!value) continue;

        buffer += value;
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const raw of lines) {
          const line = raw.trim();
          if (line.startsWith('{') && line.endsWith('}')) {
            this.onData(line);
          }
        }
      } catch (err) {
        if (this._keepReading) this.onError(err);
        break;
      }
    }

    if (this.isConnected) await this.disconnect();
  }

  async write(command) {
    if (!this.writer || !this.isConnected) return false;
    try {
      await this.writer.write(`${command}\n`);
      return true;
    } catch (err) {
      this.onError(err);
      return false;
    }
  }

  async disconnect() {
    this._keepReading = false;
    const wasConnected = this.isConnected;
    this.isConnected = false;

    try {
      if (this.reader) {
        await this.reader.cancel();
        this.reader.releaseLock();
      }
    } catch { /* ignore */ }

    try {
      if (this.writer) {
        await this.writer.close();
        this.writer.releaseLock();
      }
    } catch { /* ignore */ }

    try {
      if (this._readableClosed) await this._readableClosed.catch(() => {});
      if (this._writableClosed) await this._writableClosed.catch(() => {});
    } catch { /* ignore */ }

    try {
      if (this.port) await this.port.close();
    } catch { /* ignore */ }

    this.port = null;
    this.reader = null;
    this.writer = null;

    if (wasConnected) this.onDisconnect();
  }
}
