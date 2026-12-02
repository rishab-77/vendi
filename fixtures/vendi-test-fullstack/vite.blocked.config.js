// Negative fixture for the external probe. Loopback works, the E2B Host header is rejected.
export default { server: { host: '0.0.0.0', port: 5173, strictPort: true, allowedHosts: [] } };
