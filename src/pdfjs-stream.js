/* szkopul++ — minimal ReadableStream for pdf.js in Firefox content scripts.
   Firefox Xray wrappers reject pdf.js's page-realm ReadableStream usage. */
(function () {
  'use strict';

  if (!/Firefox\//.test(navigator.userAgent)) return;

  class SppReadableStream {
    constructor(underlyingSource = {}, strategy = {}) {
      this._source = underlyingSource || {};
      this._size = typeof (strategy && strategy.size) === 'function' ? strategy.size : () => 1;
      this._hwm = strategy && Number.isFinite(strategy.highWaterMark) ? strategy.highWaterMark : 1;
      this._queue = [];
      this._queuedSize = 0;
      this._closed = false;
      this._errored = null;
      this._readers = [];
      this._pullPromise = null;
      this._started = false;
      this._controller = {
        get desiredSize() {
          return this._stream._closed || this._stream._errored ? null : this._stream._hwm - this._stream._queuedSize;
        },
        enqueue: (chunk) => {
          if (this._closed || this._errored) return;
          this._queue.push(chunk);
          this._queuedSize += Number(this._size(chunk)) || 0;
          this._flush();
        },
        close: () => {
          if (this._closed || this._errored) return;
          this._closed = true;
          this._flush();
        },
        error: (err) => {
          if (this._closed || this._errored) return;
          this._errored = err || new Error('Stream error');
          this._queue = [];
          this._queuedSize = 0;
          this._flush();
        },
      };
      this._controller._stream = this;
      let startResult;
      try {
        startResult = this._source.start ? this._source.start(this._controller) : undefined;
      } catch (err) {
        this._controller.error(err);
      }
      Promise.resolve(startResult).then(
        () => {
          this._started = true;
          this._maybePull();
        },
        (err) => this._controller.error(err)
      );
    }

    _flush() {
      while (this._readers.length) {
        if (this._queue.length) {
          const value = this._queue.shift();
          this._queuedSize -= Number(this._size(value)) || 0;
          this._readers.shift().resolve({ value, done: false });
        } else if (this._errored) {
          this._readers.shift().reject(this._errored);
        } else if (this._closed) {
          this._readers.shift().resolve({ value: undefined, done: true });
        } else {
          break;
        }
      }
    }

    _maybePull() {
      if (!this._started || this._closed || this._errored || this._pullPromise) return;
      if (!this._source.pull) return;
      if (this._controller.desiredSize <= 0) return;
      if (!this._readers.length && this._queue.length) return;
      let result;
      try {
        result = this._source.pull(this._controller);
      } catch (err) {
        this._controller.error(err);
        return;
      }
      this._pullPromise = Promise.resolve(result).then(
        () => {
          this._pullPromise = null;
        },
        (err) => {
          this._pullPromise = null;
          this._controller.error(err);
        }
      );
    }

    getReader() {
      const stream = this;
      return {
        read() {
          if (stream._queue.length) {
            const value = stream._queue.shift();
            stream._queuedSize -= Number(stream._size(value)) || 0;
            stream._maybePull();
            return Promise.resolve({ value, done: false });
          }
          if (stream._errored) return Promise.reject(stream._errored);
          if (stream._closed) return Promise.resolve({ value: undefined, done: true });
          return new Promise((resolve, reject) => {
            stream._readers.push({ resolve, reject });
            stream._maybePull();
          });
        },
        cancel(reason) {
          stream._closed = true;
          stream._queue = [];
          stream._queuedSize = 0;
          stream._flush();
          if (stream._source.cancel) {
            try {
              return Promise.resolve(stream._source.cancel(reason));
            } catch (err) {
              return Promise.reject(err);
            }
          }
          return Promise.resolve();
        },
        releaseLock() {},
      };
    }
  }

  globalThis.ReadableStream = SppReadableStream;
})();
