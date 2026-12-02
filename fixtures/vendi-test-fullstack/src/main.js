const message = document.querySelector('#message');
try {
  const response = await fetch(new URL('/api/hello', import.meta.env.VITE_API_URL));
  if (!response.ok) throw new Error('Backend unavailable');
  message.textContent = (await response.json()).message;
} catch {
  message.textContent = 'Could not reach the backend';
}
