// Canopy Tag VR in the browser: the same C game, compiled to WebAssembly. This file is the "platform": WebGL2 (the GL calls),
// WebXR (head, hands, buttons, haptics), WebSocket (online play with the Quest app on the same server), Web Audio, localStorage.
'use strict';
const VERSION = '4.5', ASSET_PARTS = ['assets1.bin', 'assets2.bin'];   // (the game data, in parts small enough to upload to GitHub)   // (the big files are cached by the browser; a new version fetches new ones)
const $ = (id) => document.getElementById(id);
const status = (t) => { const s = $('status'); if (s) s.textContent = t; };
let wasm, mem, gl, canvas, X;   // X = the wasm exports
let u8 = new Uint8Array(0), f32 = new Float32Array(0), i32 = new Int32Array(0), u16 = new Uint16Array(0), i16 = new Int16Array(0);
function views() { if (u8.buffer !== mem.buffer) { u8 = new Uint8Array(mem.buffer); f32 = new Float32Array(mem.buffer); i32 = new Int32Array(mem.buffer); u16 = new Uint16Array(mem.buffer); i16 = new Int16Array(mem.buffer); } }
const dec = new TextDecoder(), enc = new TextEncoder();
function cstr(p) { views(); let e = p; while (u8[e]) e++; return dec.decode(u8.subarray(p, e)); }
function putStr(s, p, max) { views(); const b = enc.encode(s); const n = Math.min(b.length, max - 1); u8.set(b.subarray(0, n), p); u8[p + n] = 0; return n; }

// ---------------------------------------------------------------- GL: integer handles <-> WebGL objects
const H = { buf: [null], tex: [null], vao: [null], prog: [null], sh: [null], loc: [null], fb: [null], rb: [null] };
function hnew(kind, obj) { H[kind].push(obj); return H[kind].length - 1; }
let unpackAlign = 4, strCache = {}, defaultFB = null;
function texBytes(w, h, format, type) {
    const ch = { 0x1903: 1, 0x8227: 2, 0x1907: 3, 0x1908: 4, 0x1909: 1, 0x190A: 2 }[format] || 4, sz = (type === 0x140B || type === 0x1403) ? 2 : type === 0x1406 ? 4 : 1;
    const row = w * ch * sz, rowA = Math.ceil(row / unpackAlign) * unpackAlign; return rowA * (h - 1) + row;
}
function texView(type, p, n) { views(); if (!p) return null; if (type === 0x140B || type === 0x1403) return new Uint16Array(mem.buffer, p, n >> 1); if (type === 0x1406) return new Float32Array(mem.buffer, p, n >> 2); return new Uint8Array(mem.buffer, p, n); }
const GL = {
    glActiveTexture: (e) => gl.activeTexture(e),
    glAttachShader: (p, s) => gl.attachShader(H.prog[p], H.sh[s]),
    glBindAttribLocation: (p, i, n) => gl.bindAttribLocation(H.prog[p], i, cstr(n)),
    glBindBuffer: (t, b) => gl.bindBuffer(t, H.buf[b]),
    glBindFramebuffer: (t, f) => gl.bindFramebuffer(t, f ? H.fb[f] : defaultFB),
    glBindRenderbuffer: (t, r) => gl.bindRenderbuffer(t, H.rb[r]),
    glBindTexture: (t, x) => gl.bindTexture(t, H.tex[x]),
    glBindVertexArray: (v) => gl.bindVertexArray(H.vao[v]),
    glBlendFunc: (a, b) => gl.blendFunc(a, b),
    glBufferData: (t, n, p, u) => { views(); if (p) gl.bufferData(t, u8.subarray(p, p + n), u); else gl.bufferData(t, n, u); },
    glBufferSubData: (t, o, n, p) => { views(); gl.bufferSubData(t, o, u8.subarray(p, p + n)); },
    glCheckFramebufferStatus: (t) => gl.checkFramebufferStatus(t),
    glClear: (m) => gl.clear(m), glClearColor: (r, g, b, a) => gl.clearColor(r, g, b, a),
    glCompileShader: (s) => gl.compileShader(H.sh[s]),
    glCreateProgram: () => hnew('prog', gl.createProgram()),
    glCreateShader: (t) => hnew('sh', gl.createShader(t)),
    glDeleteBuffers: (n, p) => { views(); for (let i = 0; i < n; i++) { const h = i32[(p >> 2) + i]; if (h && H.buf[h]) { gl.deleteBuffer(H.buf[h]); H.buf[h] = null; } } },
    glDeleteVertexArrays: (n, p) => { views(); for (let i = 0; i < n; i++) { const h = i32[(p >> 2) + i]; if (h && H.vao[h]) { gl.deleteVertexArray(H.vao[h]); H.vao[h] = null; } } },
    glDepthMask: (f) => gl.depthMask(!!f),
    glDisable: (c) => gl.disable(c), glEnable: (c) => gl.enable(c),
    glDrawArrays: (m, f, n) => gl.drawArrays(m, f, n),
    glDrawElements: (m, n, t, o) => gl.drawElements(m, n, t, o),
    glEnableVertexAttribArray: (i) => gl.enableVertexAttribArray(i),
    glFinish: () => gl.finish(),
    glFramebufferRenderbuffer: (t, a, rt, r) => gl.framebufferRenderbuffer(t, a, rt, H.rb[r]),
    glFramebufferTexture2D: (t, a, tt, x, l) => gl.framebufferTexture2D(t, a, tt, H.tex[x], l),
    glGenBuffers: (n, p) => { for (let i = 0; i < n; i++) { const h = hnew('buf', gl.createBuffer()); views(); i32[(p >> 2) + i] = h; } },
    glGenFramebuffers: (n, p) => { for (let i = 0; i < n; i++) { const h = hnew('fb', gl.createFramebuffer()); views(); i32[(p >> 2) + i] = h; } },
    glGenRenderbuffers: (n, p) => { for (let i = 0; i < n; i++) { const h = hnew('rb', gl.createRenderbuffer()); views(); i32[(p >> 2) + i] = h; } },
    glGenTextures: (n, p) => { for (let i = 0; i < n; i++) { const h = hnew('tex', gl.createTexture()); views(); i32[(p >> 2) + i] = h; } },
    glGenVertexArrays: (n, p) => { for (let i = 0; i < n; i++) { const h = hnew('vao', gl.createVertexArray()); views(); i32[(p >> 2) + i] = h; } },
    glGenerateMipmap: (t) => gl.generateMipmap(t),
    glGetAttribLocation: (p, n) => gl.getAttribLocation(H.prog[p], cstr(n)),
    glGetError: () => gl.getError(),
    glGetProgramInfoLog: (p, max, lp, out) => { const s = gl.getProgramInfoLog(H.prog[p]) || ''; const n = putStr(s, out, max); if (lp) { views(); i32[lp >> 2] = n; } },
    glGetProgramiv: (p, pn, out) => { let v; if (pn === 0x8B84) v = (gl.getProgramInfoLog(H.prog[p]) || '').length + 1; else { v = gl.getProgramParameter(H.prog[p], pn); v = v === true ? 1 : v === false ? 0 : v | 0; } views(); i32[out >> 2] = v; },
    glGetShaderInfoLog: (s, max, lp, out) => { const t = gl.getShaderInfoLog(H.sh[s]) || ''; const n = putStr(t, out, max); if (lp) { views(); i32[lp >> 2] = n; } },
    glGetShaderiv: (s, pn, out) => { let v; if (pn === 0x8B84) v = (gl.getShaderInfoLog(H.sh[s]) || '').length + 1; else { v = gl.getShaderParameter(H.sh[s], pn); v = v === true ? 1 : v === false ? 0 : v | 0; } views(); i32[out >> 2] = v; },
    glGetString: (name) => {
        if (strCache[name]) return strCache[name];
        let s = name === 0x1F03 ? (gl.getExtension('EXT_texture_filter_anisotropic') ? 'GL_EXT_texture_filter_anisotropic' : '') : name === 0x1F00 ? 'WebGL' : name === 0x1F01 ? 'WebGL2' : name === 0x1F02 ? 'OpenGL ES 3.0 WebGL 2.0' : '';
        const b = enc.encode(s), p = X.web_malloc(b.length + 1); views(); u8.set(b, p); u8[p + b.length] = 0; strCache[name] = p; return p;
    },
    glGetUniformLocation: (p, n) => { const l = gl.getUniformLocation(H.prog[p], cstr(n)); return l ? hnew('loc', l) : -1; },
    glGetVertexAttribiv: (i, pn, out) => { let v = gl.getVertexAttrib(i, pn); v = v === true ? 1 : v === false ? 0 : (v && v.length !== undefined) ? 0 : v | 0; views(); i32[out >> 2] = v; },
    glLinkProgram: (p) => { gl.linkProgram(H.prog[p]); if (!gl.getProgramParameter(H.prog[p], gl.LINK_STATUS)) console.warn('link:', gl.getProgramInfoLog(H.prog[p])); },
    glPixelStorei: (p, v) => { if (p === 0x0CF5) unpackAlign = v; gl.pixelStorei(p, v); },
    glPolygonOffset: (f, u) => gl.polygonOffset(f, u),
    glReadPixels: (x, y, w, h, f, t, p) => { gl.readPixels(x, y, w, h, f, t, texView(t, p, texBytes(w, h, f, t))); },
    glRenderbufferStorage: (t, f, w, h) => gl.renderbufferStorage(t, f, w, h),
    glShaderSource: (s, count, pp, lp) => { views(); let src = ''; for (let i = 0; i < count; i++) { const p = i32[(pp >> 2) + i]; if (lp && i32[(lp >> 2) + i] >= 0) { const n = i32[(lp >> 2) + i]; src += dec.decode(u8.subarray(p, p + n)); } else src += cstr(p); } gl.shaderSource(H.sh[s], src); },
    glTexImage2D: (t, lvl, ifmt, w, h, b, fmt, type, p) => { gl.texImage2D(t, lvl, ifmt, w, h, b, fmt, type, p ? texView(type, p, texBytes(w, h, fmt, type)) : null); },
    glTexSubImage2D: (t, lvl, x, y, w, h, fmt, type, p) => { gl.texSubImage2D(t, lvl, x, y, w, h, fmt, type, texView(type, p, texBytes(w, h, fmt, type))); },
    glTexParameterf: (t, p, v) => gl.texParameterf(t, p, v), glTexParameteri: (t, p, v) => gl.texParameteri(t, p, v),
    glUniform1f: (l, a) => gl.uniform1f(H.loc[l] || null, a), glUniform1i: (l, a) => gl.uniform1i(H.loc[l] || null, a),
    glUniform2f: (l, a, b) => gl.uniform2f(H.loc[l] || null, a, b), glUniform3f: (l, a, b, c) => gl.uniform3f(H.loc[l] || null, a, b, c), glUniform4f: (l, a, b, c, d) => gl.uniform4f(H.loc[l] || null, a, b, c, d),
    glUniform3fv: (l, n, p) => { views(); gl.uniform3fv(H.loc[l] || null, f32.subarray(p >> 2, (p >> 2) + 3 * n)); },
    glUniform4fv: (l, n, p) => { views(); gl.uniform4fv(H.loc[l] || null, f32.subarray(p >> 2, (p >> 2) + 4 * n)); },
    glUniformMatrix3fv: (l, n, tr, p) => { views(); gl.uniformMatrix3fv(H.loc[l] || null, !!tr, f32.subarray(p >> 2, (p >> 2) + 9 * n)); },
    glUniformMatrix4fv: (l, n, tr, p) => { views(); gl.uniformMatrix4fv(H.loc[l] || null, !!tr, f32.subarray(p >> 2, (p >> 2) + 16 * n)); },
    glUseProgram: (p) => gl.useProgram(H.prog[p]),
    glVertexAttribPointer: (i, n, t, norm, st, o) => gl.vertexAttribPointer(i, n, t, !!norm, st, o),
    glViewport: (x, y, w, h) => gl.viewport(x, y, w, h),
};

// ---------------------------------------------------------------- the network (online with the Quest app)
let ws = null, wsQ = [], wsFailed = false;
const NETJS = {
    js_ws_open: (p) => { const url = cstr(p); try { if (ws) ws.close(); } catch (e) {} wsQ = []; wsFailed = false;
        try { ws = new WebSocket(url); ws.onmessage = (ev) => { if (typeof ev.data === 'string') wsQ.push(ev.data); }; ws.onerror = () => { wsFailed = true; }; ws.onclose = () => { wsFailed = true; }; } catch (e) { wsFailed = true; ws = null; } return 0; },
    js_ws_state: () => !ws ? 3 : ws.readyState === 1 ? 1 : ws.readyState === 0 ? 0 : wsFailed ? 3 : 2,
    js_ws_send: (p, n) => { if (ws && ws.readyState === 1) { views(); ws.send(dec.decode(u8.subarray(p, p + n))); } },
    js_ws_recv: (out, max) => { if (!wsQ.length) return 0; const m = wsQ.shift(); return putStr(m, out, max); },
    js_ws_close: () => { try { if (ws) ws.close(); } catch (e) {} ws = null; wsQ = []; },
};
const SYS = {
    js_sin: Math.sin, js_cos: Math.cos, js_tan: Math.tan, js_exp: Math.exp, js_pow: Math.pow, js_atan2: Math.atan2,
    js_log: (p) => console.log('[game]', cstr(p)), js_abort: (p) => { const m = cstr(p); console.error(m); status('Error: ' + m); throw new Error(m); },
    js_load: (out, max) => { const s = localStorage.getItem('canopytag_save'); if (!s) return 0; return putStr(s, out, max); },
    js_save: (p) => { try { localStorage.setItem('canopytag_save', cstr(p)); } catch (e) {} },
};

// ---------------------------------------------------------------- input: WebXR (or a still preview before you enter VR)
let IN = 0;   // pointer to the game's XRInput
const OFF = { head: 0, headQ: 3, hand: 7, handQ: 13, grip: 21, trigger: 23, stickX: 25, btnA: 26, btnX: 27, btnY: 28, btnB: 29, stickClick: 30, aimQ: 31, hasAim: 39, thumb: 41, trigTouch: 43 };
function setF(i, v) { f32[(IN >> 2) + i] = v; }
function setPose(at, qat, pose) { const p = pose.transform.position, q = pose.transform.orientation; setF(at, p.x); setF(at + 1, p.y); setF(at + 2, p.z); setF(qat, q.x); setF(qat + 1, q.y); setF(qat + 2, q.z); setF(qat + 3, q.w); }
function readXRInput(frame, refSpace) {
    views(); const vp = frame.getViewerPose(refSpace); if (vp) setPose(OFF.head, OFF.headQ, vp);
    for (const src of frame.session.inputSources) {
        const i = src.handedness === 'left' ? 0 : src.handedness === 'right' ? 1 : -1; if (i < 0) continue;
        if (src.gripSpace) { const gp = frame.getPose(src.gripSpace, refSpace); if (gp) setPose(OFF.hand + i * 3, OFF.handQ + i * 4, gp); }
        i32[(IN >> 2) + OFF.hasAim + i] = 0; if (src.targetRaySpace) { const ap = frame.getPose(src.targetRaySpace, refSpace); if (ap) { const q = ap.transform.orientation; setF(OFF.aimQ + i * 4, q.x); setF(OFF.aimQ + i * 4 + 1, q.y); setF(OFF.aimQ + i * 4 + 2, q.z); setF(OFF.aimQ + i * 4 + 3, q.w); i32[(IN >> 2) + OFF.hasAim + i] = 1; } }
        const g = src.gamepad; if (!g) continue; const b = (k) => g.buttons[k] ? g.buttons[k].value : 0, t = (k) => g.buttons[k] && (g.buttons[k].touched || g.buttons[k].pressed) ? 1 : 0;
        setF(OFF.trigger + i, b(0)); setF(OFF.grip + i, b(1)); setF(OFF.trigTouch + i, t(0)); setF(OFF.thumb + i, (t(3) || t(4) || t(5)) ? 1 : 0);
        if (i === 1) { setF(OFF.btnA, b(4)); setF(OFF.btnB, b(5)); setF(OFF.stickClick, b(3)); setF(OFF.stickX, g.axes.length > 2 ? g.axes[2] : 0); }
        else { setF(OFF.btnX, b(4)); setF(OFF.btnY, b(5)); }
    }
}
function haptics(session) {
    const h = X.web_haptics() >> 2; views(); const amp = [f32[h], f32[h + 1]], dur = [f32[h + 2], f32[h + 3]];
    if (!session) return;
    for (const src of session.inputSources) { const i = src.handedness === 'left' ? 0 : src.handedness === 'right' ? 1 : -1; if (i < 0 || amp[i] <= 0 || !src.gamepad) continue;
        const a = src.gamepad.hapticActuators && src.gamepad.hapticActuators[0]; if (a && a.pulse) a.pulse(Math.min(1, amp[i]), Math.max(1, dur[i] * 1000)); }
}

// ---------------------------------------------------------------- audio (the game's mixer, called by the browser for each block)
let actx = null, abuf = 0;
function startAudio() {
    if (actx) { actx.resume(); return; } actx = new (window.AudioContext || window.webkitAudioContext)(); const N = 2048; abuf = X.web_malloc(N * 4);
    const node = actx.createScriptProcessor(N, 0, 2); node.onaudioprocess = (e) => { const L = e.outputBuffer.getChannelData(0), R = e.outputBuffer.getChannelData(1), n = L.length;
        X.web_audio(abuf, n, actx.sampleRate); views(); const s = abuf >> 1; for (let i = 0; i < n; i++) { L[i] = i16[s + 2 * i] / 32768; R[i] = i16[s + 2 * i + 1] / 32768; } };
    node.connect(actx.destination);
}

// ---------------------------------------------------------------- frames
let xrSession = null, xrRef = null, lastT = 0, previewYaw = 0, previewPitch = 0;
const tmpM = () => X.web_malloc(64);
let viewPtr = 0;
function renderEye(projMatrix, viewMatrix, vp) {
    const P = projMatrix, l = (P[8] - 1) / P[0], r = (P[8] + 1) / P[0], d = (P[9] - 1) / P[5], u = (P[9] + 1) / P[5];
    const proj = X.web_proj(l, r, d, u); views(); f32.set(viewMatrix, viewPtr >> 2);
    gl.viewport(vp.x, vp.y, vp.width, vp.height); gl.enable(gl.SCISSOR_TEST); gl.scissor(vp.x, vp.y, vp.width, vp.height);
    const sky = X.web_sky() >> 2; views(); gl.depthMask(true); gl.clearColor(f32[sky], f32[sky + 1], f32[sky + 2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST);
    X.web_render(proj, viewPtr);
}
function onXRFrame(t, frame) {
    const s = frame.session; s.requestAnimationFrame(onXRFrame); const dt = lastT ? (t - lastT) / 1000 : 0; lastT = t;
    readXRInput(frame, xrRef); X.web_update(dt); haptics(s);
    const pose = frame.getViewerPose(xrRef); if (!pose) return; const layer = s.renderState.baseLayer; defaultFB = layer.framebuffer; gl.bindFramebuffer(gl.FRAMEBUFFER, defaultFB);
    for (const v of pose.views) renderEye(v.projectionMatrix, v.transform.inverse.matrix, layer.getViewport(v));
}
function previewFrame(t) {   // before VR: the lobby, still, through a window you can drag to look around
    if (xrSession) return; requestAnimationFrame(previewFrame); const dt = lastT ? (t - lastT) / 1000 : 0; lastT = t;
    views(); const cy = Math.cos(previewYaw / 2), sy = Math.sin(previewYaw / 2), cp = Math.cos(previewPitch / 2), sp = Math.sin(previewPitch / 2);
    const q = [cy * sp, sy * cp, -sy * sp, cy * cp];   // yaw then pitch
    setF(OFF.head, 0); setF(OFF.head + 1, 1.25); setF(OFF.head + 2, 0); for (let k = 0; k < 4; k++) setF(OFF.headQ + k, q[k]);
    for (let i = 0; i < 2; i++) { setF(OFF.hand + i * 3, i ? .22 : -.22); setF(OFF.hand + i * 3 + 1, .85); setF(OFF.hand + i * 3 + 2, -.15); setF(OFF.handQ + i * 4 + 3, 1); }
    X.web_update(dt); haptics(null);
    const w = canvas.clientWidth | 0, h = canvas.clientHeight | 0; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    defaultFB = null; gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const f = 1 / Math.tan(35 * Math.PI / 180), a = w / h, P = new Float32Array([f / a, 0, 0, 0, 0, f, 0, 0, 0, 0, -1, -1, 0, 0, -.1, 0]);
    // the view: inverse of the head pose
    const x = q[0], y = q[1], z = q[2], ww = q[3]; const R = [1 - 2 * (y * y + z * z), 2 * (x * y + z * ww), 2 * (x * z - y * ww), 2 * (x * y - z * ww), 1 - 2 * (x * x + z * z), 2 * (y * z + x * ww), 2 * (x * z + y * ww), 2 * (y * z - x * ww), 1 - 2 * (x * x + y * y)];
    const pos = [0, 1.25, 0], V = new Float32Array([R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, 0, 0, 0, 1]);
    V[12] = -(V[0] * pos[0] + V[4] * pos[1] + V[8] * pos[2]); V[13] = -(V[1] * pos[0] + V[5] * pos[1] + V[9] * pos[2]); V[14] = -(V[2] * pos[0] + V[6] * pos[1] + V[10] * pos[2]);
    renderEye(P, V, { x: 0, y: 0, width: w, height: h });
}
async function enterVR() {
    if (!navigator.xr) { status('This browser has no WebXR. Open this page in the Quest browser.'); return; }
    startAudio();
    try {
        const s = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] }); xrSession = s;
        await gl.makeXRCompatible(); s.updateRenderState({ baseLayer: new XRWebGLLayer(s, gl, { antialias: true }), depthNear: .05, depthFar: 160 });
        xrRef = await s.requestReferenceSpace('local-floor'); lastT = 0;
        s.addEventListener('end', () => { xrSession = null; defaultFB = null; status('Left VR. Press ENTER VR to go back in.'); lastT = 0; requestAnimationFrame(previewFrame); });
        s.requestAnimationFrame(onXRFrame); status('In VR.');
    } catch (e) { status('Could not start VR: ' + e.message); }
}

// ---------------------------------------------------------------- start up
async function fetchWithProgress(url, label) {
    const r = await fetch(url); if (!r.ok) throw new Error(url + ': ' + r.status); const total = +r.headers.get('content-length') || 0;
    if (!r.body || !total) return new Uint8Array(await r.arrayBuffer());
    const rd = r.body.getReader(), parts = []; let got = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; status(label + ' ' + Math.round(got / total * 100) + '%'); }
    const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
async function main() {
    canvas = $('c'); gl = canvas.getContext('webgl2', { xrCompatible: true, antialias: true, alpha: false, depth: true });
    if (!gl) { status('WebGL2 is not available in this browser.'); return; }
    status('Loading the game...');
    const imports = { env: Object.assign({}, GL, NETJS, SYS) };
    const wbytes = await fetchWithProgress('game.wasm?v=' + VERSION, 'Loading the game');
    const inst = await WebAssembly.instantiate(wbytes, imports); wasm = inst.instance; X = wasm.exports; mem = X.memory; views();
    const parts = []; for (let i = 0; i < ASSET_PARTS.length; i++) parts.push(await fetchWithProgress(ASSET_PARTS[i] + '?v=' + VERSION, 'Loading sounds and textures (' + (i + 1) + '/' + ASSET_PARTS.length + ')'));
    const assets = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); { let o = 0; for (const p of parts) { assets.set(p, o); o += p.length; } }
    const ap = X.web_malloc(assets.length); views(); u8.set(assets, ap);
    IN = X.web_input(); viewPtr = tmpM();
    // online: the server this page came from (or ?server=wss://...)
    const qs = new URLSearchParams(location.search); let srv = qs.get('server');
    if (!srv && (location.protocol === 'https:' || location.protocol === 'http:') && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') srv = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host;
    if (srv) putStr(srv, X.web_server_buf(), 256);
    status('Starting...');
    if (X.web_init(ap, assets.length) !== 0) { status('The game failed to start (see the console).'); return; }
    status(navigator.xr ? 'Ready. Put on your headset and press ENTER VR.' : 'Ready (preview). Open this page in the Quest browser to play in VR.');
    const btn = $('vr'); btn.disabled = false; btn.onclick = enterVR;
    if (navigator.xr && navigator.xr.isSessionSupported) navigator.xr.isSessionSupported('immersive-vr').then((ok) => { if (!ok) { btn.textContent = 'VR NOT AVAILABLE HERE'; status('Ready (preview). This browser can\'t do VR: open the page in the Quest browser.'); } });
    let drag = null; canvas.onpointerdown = (e) => { drag = [e.clientX, e.clientY]; startAudio(); }; window.onpointerup = () => { drag = null; };
    canvas.onpointermove = (e) => { if (!drag) return; previewYaw -= (e.clientX - drag[0]) * .005; previewPitch = Math.max(-1.2, Math.min(1.2, previewPitch - (e.clientY - drag[1]) * .005)); drag = [e.clientX, e.clientY]; };
    const dbgBuf = X.web_malloc(1024); window.__ctag = { X, state: () => cstr(X.web_state()), ws: () => ws && ws.readyState,   // (for testing)
        dbg: () => { X.game_debug(dbgBuf, 1024); return cstr(dbgBuf); }, op: (n) => { views(); u8[dbgBuf] = 0; X.game_debug_city(n, dbgBuf, 1024); return cstr(dbgBuf); } };
    requestAnimationFrame(previewFrame);
}
main().catch((e) => { console.error(e); status('Error: ' + e.message); });
