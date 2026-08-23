const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export const isTransientNetworkError = (error) => {
  const status = Number(error?.response?.status || error?.status || 0);
  const code = String(error?.code || error?.cause?.code || '').toUpperCase();
  const message = String(error?.message || '').toLowerCase();

  return [408, 425, 429, 500, 502, 503, 504, 520, 522, 524].includes(status)
    || ['ECONNABORTED', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT'].includes(code)
    || message.includes('fetch failed')
    || message.includes('network error')
    || message.includes('socket hang up')
    || message.includes('timeout');
};

export const withTransientRetry = async (operation, options = {}) => {
  const attempts = Math.max(Number(options.attempts) || 3, 1);
  const baseDelayMs = Math.max(Number(options.baseDelayMs) || 350, 0);
  const label = options.label || 'external_request';

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (error) {
      if (attempt >= attempts || !isTransientNetworkError(error)) throw error;
      const delayMs = baseDelayMs * (2 ** (attempt - 1));
      console.warn(JSON.stringify({
        level: 'warning', event: 'transient_request_retry', label, attempt,
        nextAttempt: attempt + 1, delayMs, message: error.message,
      }));
      await wait(delayMs);
    }
  }

  throw new Error('A operação externa não pôde ser concluída.');
};
