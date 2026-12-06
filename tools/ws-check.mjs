const url = 'ws://192.168.8.50:81';   // ESP32 STA 静态 IP；走热点回退时改成 ws://192.168.4.1:81
const ws = new WebSocket(url);
let buf = '';
let frames = [];
let done = false;

function finish() {
  if (done) return;
  done = true;
  try { ws.close(); } catch (e) {}
  const hasD = buf.includes('P1D\n');
  const hasU = buf.includes('P1U\n');
  console.log('FRAMES', JSON.stringify(frames));
  console.log('HAS_P1D', hasD);
  console.log('HAS_P1U', hasU);
  process.exit(hasD && hasU ? 0 : 1);
}

ws.onopen = () => {
  console.log('OPEN', url);
  ws.send('S\n');
  setTimeout(() => ws.send('T\n'), 200);
};
ws.onmessage = (e) => {
  if (typeof e.data !== 'string') return;
  frames.push(e.data);
  buf += e.data;
  console.log('FRAME', JSON.stringify(e.data));
};
ws.onerror = () => { console.log('WS_ERROR'); finish(); };
ws.onclose = () => { console.log('CLOSE'); finish(); };
setTimeout(() => finish(), 5000);
