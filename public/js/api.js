// Thin fetch wrapper + socket singleton.
export class ApiError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status; }
}

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('network', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || 'generic', res.status);
  return data;
}

export const get = (p) => api(p);
export const post = (p, body = {}) => api(p, { method: 'POST', body });
export const put = (p, body = {}) => api(p, { method: 'PUT', body });
export const del = (p) => api(p, { method: 'DELETE' });

let socket = null;
export function getSocket() {
  if (!socket) {
    // eslint-disable-next-line no-undef
    socket = io({ transports: ['websocket', 'polling'] });
  }
  return socket;
}
export function closeSocket() {
  socket?.disconnect();
  socket = null;
}

// Promise wrapper for socket.emit with ack
export function emit(event, payload) {
  return new Promise((resolve, reject) => {
    getSocket().timeout(10000).emit(event, payload, (err, res) => {
      if (err) return reject(new ApiError('network', 0));
      if (res?.error) return reject(new ApiError(res.error, 400));
      resolve(res);
    });
  });
}
