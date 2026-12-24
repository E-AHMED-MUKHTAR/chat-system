/** Small fetch wrapper: JSON or FormData in, parsed JSON or an Error with the server's message out. */
export async function api(path, { method = 'GET', body } = {}) {
  const isForm = body instanceof FormData;
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body && !isForm ? { 'Content-Type': 'application/json' } : {},
      body: body && !isForm ? JSON.stringify(body) : body,
    });
  } catch {
    throw new Error('No connection. Check your network and try again.');
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) location.assign('/login');
    throw new Error(data.error?.message || data.msg || 'Something went wrong');
  }
  return data;
}
