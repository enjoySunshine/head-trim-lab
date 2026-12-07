function u16(n) { return [(n >> 8) & 255, n & 255]; }
function f64(n) {
  const b = new ArrayBuffer(8);
  new DataView(b).setFloat64(0, n, false);
  return [...new Uint8Array(b)];
}
function amfStr(s) {
  const u = [...Buffer.from(s)];
  return [0x02, ...u16(u.length), ...u];
}
function prop(name, bytes) {
  const u = [...Buffer.from(name)];
  return [...u16(u.length), ...u, ...bytes];
}
function num(n) { return [0x00, ...f64(n)]; }
function script(props) {
  const body = [...amfStr('onMetaData'), 0x03, ...props.flat(), 0x00, 0x00, 0x09];
  const dataSize = body.length;
  const tag = [18, (dataSize >> 16) & 255, (dataSize >> 8) & 255, dataSize & 255, 0, 0, 0, 0, 0, 0, 0, ...body];
  const prev = 11 + dataSize;
  const flv = [0x46, 0x4C, 0x56, 0x01, 0x00, 0, 0, 0, 9, 0, 0, 0, 0, ...tag, (prev >> 24) & 255, (prev >> 16) & 255, (prev >> 8) & 255, prev & 255];
  return new Uint8Array(flv).buffer;
}
const FLVDemuxer = (await import('../src/demux/flv-demuxer.js')).default;
const MP4 = (await import('../src/remux/mp4-generator.js')).default;
const Log = (await import('../src/utils/logger.js')).default;
Log.ENABLE_VERBOSE = false;
function hex(a) { return [...a].map((b) => b.toString(16).padStart(2, '0')).join(' '); }
function cell(v) { return v === undefined || v === null ? '' : String(v); }
function find(bytes, four) {
  const s = [...four].map((c) => c.charCodeAt(0));
  for (let i = 0; i < bytes.length - 24; i++) {
    if (s.every((c, k) => bytes[i + k] === c)) return i;
  }
  return -1;
}
function row(name, trim) {
  const props = [prop('duration', num(4)), prop('width', num(200)), prop('height', num(100))];
  if (trim !== undefined) props.push(prop('trim', num(trim)));
  const buf = script(props);
  const demux = new FLVDemuxer(FLVDemuxer.probe(buf), {});
  demux.onError = () => {};
  demux.onMediaInfo = () => {};
  demux.onTrackMetadata = () => {};
  demux.onDataAvailable = () => {};
  demux.parseChunks(buf, 0);
  const info = demux._mediaInfo;
  const box = MP4.moov({
    id: 1, type: 'audio', timescale: 1000, duration: info.duration,
    codec: 'mp3', channelCount: 2, audioSampleRate: 44100,
    config: [], presentWidth: 0, presentHeight: 0,
    trim: info.trim,
  });
  const bytes = new Uint8Array(box);
  const el = find(bytes, 'elst');
  const md = find(bytes, 'mdhd');
  const meta = info.metadata || {};
  const elst = el < 0 ? ['', '', '', ''] : [
    hex(bytes.slice(el + 8, el + 12)),
    hex(bytes.slice(el + 12, el + 16)),
    hex(bytes.slice(el + 16, el + 20)),
    hex(bytes.slice(el + 20, el + 24)),
  ];
  process.stdout.write([
    name, cell(meta.trim), cell(info.trim), cell(info.duration), cell(info.width), cell(info.height),
    String(bytes.length), elst[0], elst[1], elst[2], elst[3],
    hex(bytes.slice(md + 16, md + 20)), hex(bytes.slice(md + 20, md + 24)),
  ].join('\t') + '\n');
}
row('plain');
row('zero', 0);
row('head', 500);
row('mid', 1000);
row('tail', 4000);
