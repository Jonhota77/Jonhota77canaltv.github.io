/* =============================================
   RETROFUTURO DIGITAL — script.js v6
   Jonh Jota Soluciones
   ============================================= */
"use strict";

// ╔══════════════════════════════════════════════════════╗
// ║  CONFIGURACIÓN — edita estos valores                 ║
// ╚══════════════════════════════════════════════════════╝
const CONFIG = {
    // Contador de audiencia en tiempo real (server.py).
    // Déjalo VACÍO ("") si no tienes el servidor encendido: así la página
    // no muestra "--" ni intenta conectarse en vano.
    // IMPORTANTE: GitHub Pages usa https, así que aquí debe ir wss://
    //   Ej. con ngrok:  "wss://tu-id.ngrok-free.app/ws"
    wsUrl: "",

    youtube: {
        label: "▶ YouTube",
        // Qué mostrar en la señal YouTube. Elige UNO:
        //   "video"    → un solo video        (usa videoId)
        //   "playlist" → una lista en bucle   (usa playlistId)  ← ideal para películas
        //   "live"     → tu transmisión en vivo actual del canal (usa channelId)
        modo: "video",

        // Parte después de ?v=  →  youtube.com/watch?v=ABC123  →  "ABC123"
        // (Vacío = el botón YouTube se oculta. El video anterior "kMNm9L0TM1w" está PRIVADO.)
        videoId: "",
        // Parte después de list= →  youtube.com/playlist?list=PLxxxx  →  "PLxxxx"
        playlistId: "",
        // ID del canal (empieza por UC...). Lo ves en YouTube Studio → Configuración → Canal → Configuración avanzada
        channelId: "",

        // Los navegadores bloquean la reproducción automática CON sonido.
        // true = arranca solo pero silenciado (el usuario sube el volumen).
        mute: false,
    },

    twitch: {
        label: "◈ Twitch",
        // Tu nombre en twitch.tv/TU_CANAL. Si lo dejas vacío, el botón Twitch se oculta.
        channel: "",
        // El "parent" que exige Twitch se calcula solo con el dominio actual.
    },

    tv247: {
        label: "◉ TV 24/7",
        // Archivo con tu parrilla de programación (películas, series, programas)
        archivo: "programacion.json",
    },

    share: {
        texto: "📺 Estoy viendo Retrofuturo Digital, TV online desde Colombia. ¡Míralo aquí!",
    },
};


// ═══════════════════════════════════════════
//  UTILIDADES
// ═══════════════════════════════════════════
const $ = (id) => document.getElementById(id);

// Limpia IDs para evitar URLs rotas (antes el videoId traía un "?" de más)
const cleanId = (s) => String(s || "").trim().replace(/[^\w-]/g, "");

// "1:32:05" | "92:05" | 5525  →  segundos
function toSeconds(v) {
    if (typeof v === "number") return Math.max(0, Math.floor(v));
    const parts = String(v || "").trim().split(":").map(Number);
    if (parts.some(isNaN)) return 0;
    return parts.reduce((acc, n) => acc * 60 + n, 0);
}

function fmtClock(date) {
    return date.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
}

function flash(el, text, ms = 2200) {
    if (!el) return;
    const prev = el.dataset.label || el.textContent;
    el.dataset.label = prev;
    el.textContent = text;
    el.classList.add("copied");
    setTimeout(() => { el.textContent = prev; el.classList.remove("copied"); }, ms);
}

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
    } catch {
        // Fallback para navegadores sin clipboard API
        const el = document.createElement("textarea");
        el.value = text;
        el.style.position = "fixed";
        el.style.opacity = "0";
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
    }
}


// ═══════════════════════════════════════════
//  COPIAR NÚMERO — Nequi / Daviplata (usado por onclick en index.html)
// ═══════════════════════════════════════════
function copyNumber(number, msgId) {
    copyText(number).then(() => flash($(msgId), "¡Copiado!"));
}
window.copyNumber = copyNumber;


// ═══════════════════════════════════════════
//  PROGRAMACIÓN 24/7
//  Funciona como un canal de TV real SIN servidor: todos los
//  espectadores ven lo mismo a la misma hora, porque la posición
//  se calcula con el reloj a partir de la fecha "inicio".
// ═══════════════════════════════════════════
let schedule = null;        // { inicio: ms, total: s, items: [...] }
let tvTimer  = null;

async function loadSchedule() {
    try {
        const res = await fetch(CONFIG.tv247.archivo, { cache: "no-cache" });
        if (!res.ok) return null;
        const data = await res.json();
        if (Array.isArray(data.franjas)) return parseFranjas(data);
        const items = (data.items || [])
            .filter(it => it && it.activo !== false)
            .map(it => ({
                titulo:      String(it.titulo || "Sin título"),
                genero:      String(it.genero || ""),
                descripcion: String(it.descripcion || ""),
                tipo:        it.tipo === "video" ? "video" : "youtube",
                id:          cleanId(it.id),
                url:         String(it.url || ""),
                duracion:    toSeconds(it.duracion),
            }))
            .filter(it => it.duracion > 0 && (it.tipo === "youtube" ? it.id : /^https:\/\//.test(it.url)));

        if (!items.length) return null;
        const inicio = Date.parse(data.inicio || "2026-01-01T00:00:00-05:00");
        const total  = items.reduce((s, it) => s + it.duracion, 0);
        return { modo: "items", inicio: isNaN(inicio) ? 0 : inicio, total, items };
    } catch (e) {
        console.warn("[TV 24/7] No se pudo leer", CONFIG.tv247.archivo, e);
        return null;
    }
}

// ───────────────────────────────────────────
//  MODO FRANJAS: parrilla por horas del día (como la TV real).
//  Cada franja muestra un canal o una lista de reproducción de YouTube.
//  No hace falta saber la duración de cada video.
// ───────────────────────────────────────────
const hhmmToMin = (t) => { const [h, m] = String(t || "0:0").split(":").map(Number); return ((h || 0) * 60 + (m || 0)) % 1440; };

function ytListFrom(f) {
    if (f.lista) return cleanId(f.lista);
    const c = cleanId(f.canal);
    // La lista "subidas" de un canal es su ID cambiando "UC" por "UU"
    return c.startsWith("UC") ? "UU" + c.slice(2) : "";
}

function parseFranjas(data) {
    const norm = (f) => f && ({
        titulo: String(f.titulo || "Programación"),
        genero: String(f.genero || ""),
        fuente: String(f.fuente || ""),
        desde:  hhmmToMin(f.desde),
        hasta:  hhmmToMin(f.hasta),
        list:   ytListFrom(f),
    });
    const porDefecto = norm(data.porDefecto);
    const franjas = data.franjas
        .filter(f => f && f.activo !== false)
        .map(norm)
        .filter(f => f.list || (porDefecto && porDefecto.list));
    if (!franjas.length && !(porDefecto && porDefecto.list)) return null;
    // Sin contenido por defecto válido, se usa la primera franja
    const defecto = (porDefecto && porDefecto.list) ? porDefecto : { ...franjas[0], desde: 0, hasta: 0 };
    return { modo: "franjas", zona: data.zonaHoraria || "America/Bogota", franjas, porDefecto: defecto };
}

// Minuto del día en la zona horaria del canal (Colombia por defecto)
function minutoActual(zona) {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: zona, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })
        .formatToParts(new Date());
    const g = (t) => Number(parts.find(p => p.type === t)?.value || 0);
    return (g("hour") % 24) * 60 + g("minute") + g("second") / 60;
}

const enFranja = (f, m) => f.desde <= f.hasta ? (m >= f.desde && m < f.hasta) : (m >= f.desde || m < f.hasta);
const minHasta = (desde, hasta) => ((hasta - desde) + 1440) % 1440 || 1440;
const fmtMin = (m) => { m = Math.round(m) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

function franjaActual() {
    const m = minutoActual(schedule.zona);
    // Si dos franjas se cruzan, gana la que está más abajo en el archivo
    const enHorario = [...schedule.franjas].reverse().find(x => enFranja(x, m));
    const f = enHorario || schedule.porDefecto;
    // Termina cuando acabe su horario o cuando empiece cualquier otra franja (lo que pase primero)
    const inicios = schedule.franjas.filter(x => x !== f).map(x => minHasta(m, x.desde));
    const fin = Math.min(enHorario ? minHasta(m, f.hasta) : 1440, ...inicios);
    const usar = f.list ? f : schedule.porDefecto;   // franja sin lista → contenido por defecto
    return { franja: f, usar, restanteMin: fin, minuto: m, esDefecto: !enHorario };
}

function renderGuideFranjas() {
    const { franja, minuto, restanteMin, esDefecto } = franjaActual();
    $("guide-now-title").textContent = (franja.genero ? franja.genero + " · " : "") + franja.titulo;
    $("guide-now-time").textContent = esDefecto ? "" : `${fmtMin(franja.desde)} – ${fmtMin(franja.hasta)}`;
    const total = esDefecto ? 0 : minHasta(franja.desde, franja.hasta);
    $("guide-progress").style.width = total ? `${((total - restanteMin) / total) * 100}%` : "0%";

    const list = $("guide-list");
    list.replaceChildren();
    // Próximas franjas ordenadas a partir de ahora
    const prox = schedule.franjas
        .filter(f => f !== franja)
        .sort((a, b) => minHasta(minuto, a.desde) - minHasta(minuto, b.desde));
    for (const f of prox.slice(0, 6)) {
        const li = document.createElement("li");
        const time = document.createElement("span");
        time.className = "guide-time";
        time.textContent = fmtMin(f.desde);
        li.append(time);
        if (f.genero) {
            const tag = document.createElement("span");
            tag.className = "guide-genre";
            tag.textContent = f.genero;
            li.append(tag);
        }
        const title = document.createElement("span");
        title.className = "guide-title";
        title.textContent = f.titulo + (f.fuente ? ` (${f.fuente})` : "");
        li.append(title);
        list.appendChild(li);
    }
}

function playFranjas() {
    const { franja, usar, restanteMin } = franjaActual();
    $("now-title").textContent = (franja.genero ? franja.genero + " · " : "") + franja.titulo;
    $("now-playing").hidden = false;
    const p = new URLSearchParams({
        list: usar.list, autoplay: "1", loop: "1", rel: "0",
        modestbranding: "1", playsinline: "1", mute: CONFIG.youtube.mute ? "1" : "0",
    });
    setIframe(`https://www.youtube.com/embed/videoseries?${p}`);
    renderGuide();
    // Al terminar la franja, cambia sola a la siguiente
    tvTimer = setTimeout(() => { if (currentPlatform === "tv247") playTv247(); }, Math.ceil(restanteMin * 60 + 2) * 1000);
}

// ¿Qué está sonando ahora y en qué segundo?
function whatsOn(now = Date.now()) {
    const elapsed = Math.floor((now - schedule.inicio) / 1000);
    let pos = ((elapsed % schedule.total) + schedule.total) % schedule.total;
    for (let i = 0; i < schedule.items.length; i++) {
        const it = schedule.items[i];
        if (pos < it.duracion) return { index: i, item: it, offset: pos, remaining: it.duracion - pos };
        pos -= it.duracion;
    }
    return { index: 0, item: schedule.items[0], offset: 0, remaining: schedule.items[0].duracion };
}

function renderGuide() {
    if (!schedule) return;
    if (schedule.modo === "franjas") return renderGuideFranjas();
    const cur = whatsOn();
    $("guide-now-title").textContent = (cur.item.genero ? cur.item.genero + " · " : "") + cur.item.titulo;
    const startAt = new Date(Date.now() - cur.offset * 1000);
    const endAt   = new Date(Date.now() + cur.remaining * 1000);
    $("guide-now-time").textContent = `${fmtClock(startAt)} – ${fmtClock(endAt)}`;
    $("guide-progress").style.width = `${(cur.offset / cur.item.duracion) * 100}%`;

    const list = $("guide-list");
    list.replaceChildren();
    let t = endAt.getTime();
    const n = Math.min(schedule.items.length - 1 || 1, 6);
    for (let k = 1; k <= n; k++) {
        const it = schedule.items[(cur.index + k) % schedule.items.length];
        const li = document.createElement("li");
        const time = document.createElement("span");
        time.className = "guide-time";
        time.textContent = fmtClock(new Date(t));
        const title = document.createElement("span");
        title.className = "guide-title";
        title.textContent = it.titulo;
        li.append(time);
        if (it.genero) {
            const tag = document.createElement("span");
            tag.className = "guide-genre";
            tag.textContent = it.genero;
            li.append(tag);
        }
        li.append(title);
        if (it.descripcion) li.title = it.descripcion;
        list.appendChild(li);
        t += it.duracion * 1000;
    }
}

function playTv247() {
    clearTimeout(tvTimer);
    if (schedule.modo === "franjas") return playFranjas();
    const cur = whatsOn();
    $("now-title").textContent = cur.item.titulo;
    $("now-playing").hidden = false;

    if (cur.item.tipo === "youtube") {
        const p = new URLSearchParams({
            autoplay: "1", start: String(cur.offset), rel: "0",
            modestbranding: "1", playsinline: "1", mute: CONFIG.youtube.mute ? "1" : "0",
        });
        setIframe(`https://www.youtube.com/embed/${cur.item.id}?${p}`);
    } else {
        const v = document.createElement("video");
        v.src = cur.item.url;
        v.controls = true;
        v.autoplay = true;
        v.playsInline = true;
        v.muted = !!CONFIG.youtube.mute;
        v.addEventListener("loadedmetadata", () => { v.currentTime = cur.offset; }, { once: true });
        // Si el archivo no carga (servidor caído, formato no soportado), avisa en pantalla
        v.addEventListener("error", () => {
            const msg = document.createElement("div");
            msg.className = "tv-error";
            msg.textContent = "Señal interrumpida · Volvemos enseguida con el siguiente programa";
            $("video-inner").replaceChildren(msg);
        }, { once: true });
        // Si el navegador bloquea el audio, reintenta silenciado
        v.addEventListener("canplay", () => v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }), { once: true });
        $("video-inner").replaceChildren(v);
    }
    renderGuide();
    // Cuando termine este programa, pasa al siguiente automáticamente
    tvTimer = setTimeout(() => { if (currentPlatform === "tv247") playTv247(); }, (cur.remaining + 1) * 1000);
}


// ═══════════════════════════════════════════
//  SELECTOR DE PLATAFORMA
// ═══════════════════════════════════════════
let currentPlatform = null;

const videoShell    = document.querySelector(".video-shell");
const watermarkText = $("watermark-text");
const switchOverlay = $("switching-overlay");

function buildYouTubeUrl() {
    const yt = CONFIG.youtube;
    const p = new URLSearchParams({
        autoplay: "1", rel: "0", modestbranding: "1", playsinline: "1",
        mute: yt.mute ? "1" : "0",
    });
    if (yt.modo === "playlist" && cleanId(yt.playlistId)) {
        p.set("list", cleanId(yt.playlistId));
        p.set("loop", "1");
        return `https://www.youtube.com/embed/videoseries?${p}`;
    }
    if (yt.modo === "live" && cleanId(yt.channelId)) {
        p.set("channel", cleanId(yt.channelId));
        return `https://www.youtube.com/embed/live_stream?${p}`;
    }
    return `https://www.youtube.com/embed/${cleanId(yt.videoId)}?${p}`;
}

function buildTwitchUrl() {
    const p = new URLSearchParams({
        channel: cleanId(CONFIG.twitch.channel),
        parent: location.hostname || "localhost",
        autoplay: "true",
    });
    return `https://player.twitch.tv/?${p}`;
}

function setIframe(url) {
    const f = document.createElement("iframe");
    f.src = url;
    f.title = "Transmisión Retrofuturo Digital";
    f.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen";
    f.referrerPolicy = "strict-origin-when-cross-origin";
    $("video-inner").replaceChildren(f);
}

function isAvailable(platform) {
    if (platform === "youtube") {
        const yt = CONFIG.youtube;
        return !!(cleanId(yt.videoId) || (yt.modo === "playlist" && cleanId(yt.playlistId)) || (yt.modo === "live" && cleanId(yt.channelId)));
    }
    if (platform === "twitch")  return !!cleanId(CONFIG.twitch.channel);
    if (platform === "tv247")   return !!schedule;
    return false;
}

function loadPlatform(platform, animate = false) {
    if (!isAvailable(platform)) platform = schedule ? "tv247" : (isAvailable("twitch") ? "twitch" : "youtube");
    currentPlatform = platform;
    try { localStorage.setItem("rd_platform", platform); } catch { /* modo privado */ }

    clearTimeout(tvTimer);
    if (animate) switchOverlay.classList.add("show");

    videoShell.classList.remove("youtube", "twitch", "tv247");
    videoShell.classList.add(platform);
    watermarkText.textContent = CONFIG[platform].label;
    $("now-playing").hidden = true;

    document.querySelectorAll(".platform-btn").forEach(btn => {
        const active = btn.dataset.platform === platform;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    setTimeout(() => {
        if (platform === "tv247")       playTv247();
        else if (platform === "twitch") setIframe(buildTwitchUrl());
        else                            setIframe(buildYouTubeUrl());
        setTimeout(() => switchOverlay.classList.remove("show"), 550);
    }, animate ? 480 : 0);
}

document.querySelectorAll(".platform-btn").forEach(btn => {
    btn.addEventListener("click", () => {
        if (btn.dataset.platform !== currentPlatform) loadPlatform(btn.dataset.platform, true);
    });
});


// ═══════════════════════════════════════════
//  TABS
// ═══════════════════════════════════════════
function showTab(target) {
    document.querySelectorAll(".tab-btn").forEach(b => {
        const on = b.dataset.tab === target;
        b.classList.toggle("active", on);
        b.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.querySelectorAll(".tab-panel").forEach(p => {
        p.classList.toggle("active", p.id === `tab-${target}`);
    });
}
document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => showTab(btn.dataset.tab));
});


// ═══════════════════════════════════════════
//  COMPARTIR EN REDES
// ═══════════════════════════════════════════
function initShare() {
    // URL limpia del canal (sin ?parámetros ni #)
    const url  = location.origin + location.pathname;
    const text = CONFIG.share.texto;
    const u = encodeURIComponent(url);
    const t = encodeURIComponent(text);

    $("sh-whatsapp").href = `https://wa.me/?text=${encodeURIComponent(text + " " + url)}`;
    $("sh-facebook").href = `https://www.facebook.com/sharer/sharer.php?u=${u}`;
    $("sh-x").href        = `https://twitter.com/intent/tweet?text=${t}&url=${u}`;
    $("sh-telegram").href = `https://t.me/share/url?url=${u}&text=${t}`;

    $("sh-copy").addEventListener("click", () =>
        copyText(url).then(() => flash($("sh-copy"), "¡Enlace copiado!")));

    // En celulares: menú nativo (Instagram, TikTok, Messenger, etc.)
    if (navigator.share) {
        const btn = $("sh-native");
        btn.hidden = false;
        btn.addEventListener("click", () =>
            navigator.share({ title: "Retrofuturo Digital", text, url }).catch(() => {}));
    }
}


// MINI-CHART + WEBSOCKET (sin cambios de lógica)

// ═══════════════════════════════════════════
//  MINI-CHART DE AUDIENCIA
// ═══════════════════════════════════════════
const chartHistory = [];
const MAX_HIST     = 20;
let   peakToday    = 0;
let   chartCtx     = null;
 
function initChart() {
    const canvas = document.getElementById("mini-chart");
    if (!canvas) return;
    chartCtx = canvas.getContext("2d");
    resizeChart();
}
 
function resizeChart() {
    const canvas = document.getElementById("mini-chart");
    if (!canvas || !chartCtx) return;
    canvas.width  = canvas.offsetWidth  || 300;
    canvas.height = canvas.offsetHeight || 32;
    drawChart();
}
 
function drawChart() {
    if (!chartCtx || chartHistory.length < 2) return;
    const W = chartCtx.canvas.width;
    const H = chartCtx.canvas.height;
    chartCtx.clearRect(0, 0, W, H);
 
    const max  = Math.max(...chartHistory, 1);
    const step = W / (MAX_HIST - 1);
 
    const grad = chartCtx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "rgba(0,240,255,0.2)");
    grad.addColorStop(1, "rgba(0,240,255,0)");
 
    chartCtx.beginPath();
    chartHistory.forEach((v, i) => {
        const x = i * step;
        const y = H - (v / max) * (H - 4) - 2;
        i === 0 ? chartCtx.moveTo(x, y) : chartCtx.lineTo(x, y);
    });
    chartCtx.lineTo((chartHistory.length - 1) * step, H);
    chartCtx.lineTo(0, H);
    chartCtx.closePath();
    chartCtx.fillStyle = grad;
    chartCtx.fill();
 
    chartCtx.beginPath();
    chartHistory.forEach((v, i) => {
        const x = i * step;
        const y = H - (v / max) * (H - 4) - 2;
        i === 0 ? chartCtx.moveTo(x, y) : chartCtx.lineTo(x, y);
    });
    chartCtx.strokeStyle = "#00f0ff";
    chartCtx.lineWidth   = 1.5;
    chartCtx.shadowColor = "#00f0ff";
    chartCtx.shadowBlur  = 4;
    chartCtx.stroke();
    chartCtx.shadowBlur  = 0;
}
 
function updateStats(n) {
    if (n > peakToday) {
        peakToday = n;
        const el = document.getElementById("stat-peak");
        if (el) el.textContent = peakToday;
    }
    chartHistory.push(n);
    if (chartHistory.length > MAX_HIST) chartHistory.shift();
    drawChart();
 
    const bar = document.getElementById("bar-now");
    if (bar) bar.style.width = Math.min((n / 50) * 100, 100) + "%";
}
 
 
// ═══════════════════════════════════════════
//  WEBSOCKET — CONTADOR EN TIEMPO REAL
// ═══════════════════════════════════════════
const elCount   = document.getElementById("viewer-count");
const elStatNow = document.getElementById("stat-now");
const elBadge   = document.getElementById("viewer-badge");
const elDot     = document.getElementById("conn-dot");
 
let ws          = null;
let reconnDelay = 3000;
let reconnTimer = null;
let pingTimer   = null;
 
function setConnStatus(state) {
    if (!elDot) return;
    elDot.className = `conn-dot ${state}`;
    elBadge?.classList.toggle("online", state === "online");
}
 
function setCount(n) {
    const txt = n >= 0 ? String(n) : "--";
    if (elCount) elCount.textContent = txt;
    if (elStatNow) {
        const prev = elStatNow.textContent;
        elStatNow.textContent = txt;
        if (prev !== txt && prev !== "--") {
            elStatNow.classList.remove("bump");
            void elStatNow.offsetWidth;
            elStatNow.classList.add("bump");
            setTimeout(() => elStatNow.classList.remove("bump"), 260);
        }
    }
    if (n >= 0) updateStats(n);
}
 
function connect() {
    if (!CONFIG.wsUrl) return;
    if (ws && ws.readyState === WebSocket.OPEN) return;
    setConnStatus("connecting");
    ws = new WebSocket(CONFIG.wsUrl);
 
    ws.onopen = () => {
        setConnStatus("online");
        reconnDelay = 3000;
        pingTimer = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) ws.send("ping");
        }, 25000);
    };
 
    ws.onmessage = ({ data }) => {
        try {
            const { viewers } = JSON.parse(data);
            if (typeof viewers === "number") setCount(viewers);
        } catch { /* ignorar */ }
    };
 
    // onerror siempre va seguido de onclose: reconectar solo en onclose
    // (antes se programaban DOS reconexiones por cada caída)
    ws.onerror = () => {};
    ws.onclose = () => {
        clearInterval(pingTimer);
        setConnStatus("offline");
        reconnTimer = setTimeout(() => {
            reconnDelay = Math.min(reconnDelay * 1.5, 30000);
            connect();
        }, reconnDelay);
    };
}
 

// ═══════════════════════════════════════════
//  ARRANQUE
// ═══════════════════════════════════════════
(async function boot() {
    initShare();

    // Señal Twitch solo si hay canal configurado
    document.querySelector('[data-platform="twitch"]').hidden  = !isAvailable("twitch");
    document.querySelector('[data-platform="youtube"]').hidden = !isAvailable("youtube");

    // Contador de audiencia solo si hay servidor configurado
    if (CONFIG.wsUrl) {
        $("viewer-badge").hidden = false;
        document.querySelector('[data-tab="counter"]').hidden = false;
        const elTotal = $("stat-total");
        if (elTotal) elTotal.textContent = "1";
        initChart();
        connect();
        window.addEventListener("resize", resizeChart);
        document.addEventListener("visibilitychange", () => {
            if (!document.hidden && (!ws || ws.readyState !== WebSocket.OPEN)) {
                clearTimeout(reconnTimer);
                reconnDelay = 3000;
                connect();
            }
        });
    }

    // Programación 24/7
    schedule = await loadSchedule();
    if (schedule) {
        document.querySelector('[data-platform="tv247"]').hidden = false;
        document.querySelector('[data-tab="guide"]').hidden = false;
        showTab("guide");
        renderGuide();
        setInterval(renderGuide, 30000);
    }

    let saved = null;
    try { saved = localStorage.getItem("rd_platform"); } catch { /* modo privado */ }
    loadPlatform(saved || (schedule ? "tv247" : "youtube"), false);
})();
