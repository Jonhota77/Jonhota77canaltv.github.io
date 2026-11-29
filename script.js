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
let programacion = null;    // programacion.json completo (incluye "canales")
let tvTimer  = null;

async function loadSchedule() {
    try {
        const res = await fetch(CONFIG.tv247.archivo, { cache: "no-cache" });
        if (!res.ok) return null;
        const data = await res.json();
        programacion = data;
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
const sentenceCase = (t) => { t = String(t || "").trim().toLocaleLowerCase("es"); return t ? t[0].toLocaleUpperCase("es") + t.slice(1) : ""; };
const hhmmToMin = (t) => { const [h, m] = String(t || "0:0").split(":").map(Number); return ((h || 0) * 60 + (m || 0)) % 1440; };

function ytListFrom(f) {
    if (f.lista) return cleanId(f.lista);
    const c = cleanId(f.canal);
    // La lista "subidas" de un canal es su ID cambiando "UC" por "UU"
    return c.startsWith("UC") ? "UU" + c.slice(2) : "";
}

// Lista de videos sueltos (para cuando no hay una lista de YouTube lista)
const videosFrom = (f) => (Array.isArray(f?.videos) ? f.videos : []).map(cleanId).filter(Boolean);
const hasSource  = (f) => !!(f && (f.list || f.videos?.length));

// URL de inserción para una franja o canal con "lista", "canal" o "videos"
function embedFor(src, extra = {}) {
    const p = new URLSearchParams({
        autoplay: "1", loop: "1", rel: "0", modestbranding: "1", playsinline: "1",
        mute: CONFIG.youtube.mute ? "1" : "0", ...extra,
    });
    if (src.videos?.length) {
        p.set("playlist", src.videos.join(","));
        return `https://www.youtube.com/embed/${src.videos[0]}?${p}`;
    }
    p.set("list", src.list);
    return `https://www.youtube.com/embed/videoseries?${p}`;
}

function parseFranjas(data) {
    const norm = (f) => f && ({
        titulo: String(f.titulo || "Programación"),
        genero: sentenceCase(f.genero),
        fuente: String(f.fuente || ""),
        desde:  hhmmToMin(f.desde),
        hasta:  hhmmToMin(f.hasta),
        list:   ytListFrom(f),
        videos: videosFrom(f),
    });
    const porDefecto = norm(data.porDefecto);
    const franjas = data.franjas
        .filter(f => f && f.activo !== false)
        .map(norm)
        .filter(f => hasSource(f) || hasSource(porDefecto));
    if (!franjas.length && !hasSource(porDefecto)) return null;
    // Sin contenido por defecto válido, se usa la primera franja
    const defecto = hasSource(porDefecto) ? porDefecto : { ...franjas[0], desde: 0, hasta: 0 };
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
    const usar = hasSource(f) ? f : schedule.porDefecto;   // franja sin lista → contenido por defecto
    return { franja: f, usar, restanteMin: fin, minuto: m, esDefecto: !enHorario };
}

function renderGuideFranjas() {
    const { franja, minuto, restanteMin, esDefecto } = franjaActual();
    $("guide-now-title").textContent = franja.titulo;
    showSponsor(franja.titulo);
    const total = esDefecto ? 0 : minHasta(franja.desde, franja.hasta);
    $("guide-now-time").textContent = esDefecto
        ? (franja.fuente ? `Con ${franja.fuente}` : "")
        : `De ${fmtMin(franja.desde)} a ${fmtMin(franja.hasta)}${franja.fuente ? `, con ${franja.fuente}` : ""}`;
    $("guide-progress").style.width = total ? `${((total - restanteMin) / total) * 100}%` : "0%";

    const list = $("guide-list");
    list.replaceChildren();
    const prox = schedule.franjas
        .filter(f => f !== franja)
        .sort((a, b) => minHasta(minuto, a.desde) - minHasta(minuto, b.desde));
    for (const f of prox.slice(0, 3)) {
        const li = document.createElement("li");
        const time = document.createElement("span");
        time.className = "guide-time";
        time.textContent = fmtMin(f.desde);
        const title = document.createElement("span");
        title.className = "guide-title";
        title.textContent = f.titulo;
        li.append(time, title);
        if (f.genero) {
            const tag = document.createElement("span");
            tag.className = "guide-genre";
            tag.textContent = f.genero;
            li.append(tag);
        }
        list.appendChild(li);
    }
    $("onair-next").hidden = !prox.length;
}

function playFranjas() {
    const { franja, usar, restanteMin } = franjaActual();
    $("now-title").textContent = franja.titulo;
    $("now-playing").hidden = false;
    setIframe(embedFor(usar));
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
    renderTimeline();
    updateChannelCards();
    if (!schedule) return;
    if (currentPlatform !== "tv247") return;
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

// ───────────────────────────────────────────
//  CANALES
//  "tv247" = la parrilla · "canal:<id>" = canales de programacion.json
//  "youtube" / "twitch" = solo si están configurados en CONFIG
// ───────────────────────────────────────────
let CHANNELS = [];

// Canal de transmisiones en directo (programacion.json → enVivo)
function liveConfig() {
    const ev = programacion?.enVivo;
    const canal = cleanId(ev?.canal);
    if (!ev || !canal.startsWith("UC")) return null;
    return {
        id: "envivo",
        marca: String(ev.marca || "En vivo"),
        nombre: String(ev.nombre || "En vivo"),
        descripcion: String(ev.descripcion || ""),
        color: "var(--live)",
        canal,
        transmitiendo: ev.transmitiendo === true,
    };
}

function buildChannels() {
    const list = [];
    const live = liveConfig();
    if (live?.transmitiendo) list.push(live);   // en directo: primero en la lista
    if (schedule) list.push({
        id: "tv247", marca: "24/7", nombre: "Retrofuturo 24/7",
        descripcion: "La parrilla del canal: documentales, programas infantiles, fe y familia, comedia y acción.",
        color: "var(--ch-247)",
    });
    for (const c of (programacion?.canales || [])) {
        if (!c || c.activo === false) continue;
        const ytList = ytListFrom(c);
        const videos = videosFrom(c);
        if ((!ytList && !videos.length) || !cleanId(c.id)) continue;
        list.push({
            id: "canal:" + cleanId(c.id),
            marca: String(c.marca || c.nombre || "Canal"),
            nombre: String(c.nombre || "Canal"),
            descripcion: String(c.descripcion || ""),
            fuente: String(c.fuente || ""),
            color: /^#[0-9a-f]{3,8}$/i.test(c.color || "") ? c.color : "var(--navy-2)",
            list: ytList,
            videos,
        });
    }
    if (live && !live.transmitiendo) list.push(live);   // sin directo: al final
    // Señales en vivo 24 horas de otros canales (sección "Noticias en vivo")
    for (const c of (programacion?.directos || [])) {
        const canal = cleanId(c?.canal);
        const video = cleanId(c?.video);
        if (!c || c.activo === false || !(canal.startsWith("UC") || video) || !cleanId(c.id)) continue;
        list.push({
            id: "directo:" + cleanId(c.id), kind: "directo",
            marca: String(c.nombre || "En vivo"), nombre: String(c.nombre || "En vivo"),
            descripcion: String(c.descripcion || ""),
            categoria: String(c.categoria || ""),
            color: /^#[0-9a-f]{3,8}$/i.test(c.color || "") ? c.color : "var(--navy-2)",
            canal, video,
        });
    }
    if (isAvailable("youtube")) list.push({ id: "youtube", marca: "YouTube", nombre: "Retrofuturo en YouTube", descripcion: "Nuestra señal en YouTube.", color: "#B3261E" });
    if (isAvailable("twitch"))  list.push({ id: "twitch",  marca: "Twitch",  nombre: "Retrofuturo en Twitch",  descripcion: "Nuestra señal en Twitch.",  color: "#5B3FA6" });
    return list;
}

const channelById = (id) => CHANNELS.find(c => c.id === id);

function isAvailable(platform) {
    if (platform === "youtube") {
        const yt = CONFIG.youtube;
        return !!(cleanId(yt.videoId) || (yt.modo === "playlist" && cleanId(yt.playlistId)) || (yt.modo === "live" && cleanId(yt.channelId)));
    }
    if (platform === "twitch")  return !!cleanId(CONFIG.twitch.channel);
    if (platform === "tv247")   return !!schedule;
    if (String(platform).startsWith("canal:")) return !!channelById(platform);
    if (platform === "envivo") return !!channelById("envivo");
    if (String(platform).startsWith("directo:")) return !!channelById(platform);
    return false;
}

function renderChannelCards() {
    const grid = $("channel-grid");
    const liveGrid = $("live-grid");
    grid.replaceChildren();
    liveGrid?.replaceChildren();
    for (const ch of CHANNELS) {
        const destino = ch.kind === "directo" && liveGrid ? liveGrid : grid;
        const card = document.createElement("article");
        card.className = "channel";
        card.setAttribute("role", "listitem");
        card.dataset.platform = ch.id;
        card.style.setProperty("--plate", ch.color);

        const plate = document.createElement("div");
        plate.className = "channel-plate";
        const pn = document.createElement("span");
        pn.className = "plate-name";
        const small = document.createElement("small");
        small.textContent = ch.kind === "directo" ? (ch.categoria || "En vivo 24 horas") : "Retrofuturo";
        pn.append(small, document.createTextNode(ch.marca));
        plate.append(pn);

        const body = document.createElement("div");
        body.className = "channel-body";
        const status = document.createElement("p");
        status.className = "channel-status";
        const dot = document.createElement("span");
        dot.className = "live-dot";
        const offline = ch.id === "envivo" && !ch.transmitiendo;
        if (offline) status.classList.add("is-off");
        status.append(dot, document.createTextNode(offline ? "Sin transmisión ahora" : "En vivo"));
        const now = document.createElement("p");
        now.className = "channel-now";
        now.dataset.now = "";
        now.textContent = ch.fuente ? `Con ${ch.fuente}` : "";
        const desc = document.createElement("p");
        desc.className = "channel-desc";
        desc.textContent = offline ? "Cuando estemos transmitiendo en directo, aquí podrás vernos." : ch.descripcion;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn-watch";
        btn.textContent = "Ver en vivo";
        btn.setAttribute("aria-label", `Ver ${ch.nombre} en vivo`);
        btn.addEventListener("click", () => {
            if (ch.id !== currentPlatform) loadPlatform(ch.id, true);
            $("en-vivo").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        });
        body.append(status, now, desc, btn);
        card.append(plate, body);
        destino.append(card);
    }
    if ($("noticias")) $("noticias").hidden = !CHANNELS.some(c => c.kind === "directo");
}

function updateChannelCards() {
    document.querySelectorAll(".channel").forEach(card => {
        const active = card.dataset.platform === currentPlatform;
        card.classList.toggle("is-active", active);
        const btn = card.querySelector(".btn-watch");
        btn.textContent = active ? "Viendo ahora" : "Ver en vivo";
        btn.setAttribute("aria-pressed", active ? "true" : "false");
        if (card.dataset.platform === "tv247" && schedule?.modo === "franjas") {
            card.querySelector("[data-now]").textContent = "Ahora: " + franjaActual().franja.titulo;
        }
    });
}

// Línea de tiempo de hoy (modo franjas)
function renderTimeline() {
    const box = $("timeline");
    if (!box) return;
    if (!schedule || schedule.modo !== "franjas") { $("programacion").hidden = true; return; }
    $("programacion").hidden = false;

    const colorDe = (g) => /docu/i.test(g) ? "var(--ch-doc)"
        : /crist|fe\b/i.test(g) ? "var(--ch-fe)"
        : /infan|niñ/i.test(g) ? "var(--ch-kids)"
        : /acci/i.test(g) ? "var(--ch-accion)"
        : /comed/i.test(g) ? "var(--ch-comedia)"
        : /pel|cine/i.test(g) ? "var(--ch-cine)" : "var(--ch-247)";
    const m = minutoActual(schedule.zona);
    const { franja: actual } = franjaActual();
    box.replaceChildren();

    const scale = document.createElement("div");
    scale.className = "tl-scale";
    scale.setAttribute("aria-hidden", "true");
    for (const h of ["00:00", "06:00", "12:00", "18:00"]) { const s = document.createElement("span"); s.textContent = h; scale.append(s); }

    const bar = document.createElement("div");
    bar.className = "tl-bar";
    bar.setAttribute("aria-hidden", "true");
    for (const f of schedule.franjas) {
        const len = minHasta(f.desde, f.hasta);
        const tramos = f.desde + len > 1440 ? [[f.desde, 1440 - f.desde], [0, f.desde + len - 1440]] : [[f.desde, len]];
        for (const [ini, dur] of tramos) {
            const b = document.createElement("div");
            b.className = "tl-block" + (f === actual ? " is-now" : "");
            b.style.left = `${(ini / 1440) * 100}%`;
            b.style.width = `${(dur / 1440) * 100}%`;
            b.style.background = colorDe(f.genero);
            const t = document.createElement("strong"); t.textContent = f.titulo;
            const h = document.createElement("span"); h.textContent = `${fmtMin(f.desde)} – ${fmtMin(f.hasta)}`;
            b.append(t, h);
            bar.append(b);
        }
    }
    const now = document.createElement("div");
    now.className = "tl-now";
    now.style.left = `${(m / 1440) * 100}%`;
    bar.append(now);

    // Versión en lista (celulares y lectores de pantalla)
    const list = document.createElement("ol");
    list.className = "tl-list";
    for (const f of [...schedule.franjas].sort((a, b) => a.desde - b.desde)) {
        const li = document.createElement("li");
        if (f === actual) li.className = "is-now";
        li.style.setProperty("--plate", colorDe(f.genero));
        const hrs = document.createElement("span");
        hrs.className = "tl-hours";
        hrs.textContent = `${fmtMin(f.desde)} – ${fmtMin(f.hasta)}`;
        const txt = document.createElement("span");
        const strong = document.createElement("strong");
        strong.textContent = f.titulo;
        txt.append(strong);
        if (f === actual) { const tag = document.createElement("span"); tag.className = "tl-now-tag"; tag.textContent = "Ahora"; txt.append(tag); }
        if (f.fuente) txt.append(document.createElement("br"), document.createTextNode(`${f.genero ? f.genero + ", con " : "Con "}${f.fuente}`));
        li.append(hrs, txt);
        list.append(li);
    }
    box.append(scale, bar, list);
}

// Panel "En vivo ahora" para canales que no son la parrilla
function renderOnAirChannel(ch) {
    showSponsor(null);
    $("guide-now-title").textContent = ch.descripcion || ch.nombre;
    $("guide-now-time").textContent = ch.fuente ? `Con ${ch.fuente}` : "";
    $("guide-progress").style.width = "0%";
    $("onair-next").hidden = true;
}

function loadPlatform(platform, animate = false) {
    if (!isAvailable(platform)) platform = CHANNELS[0]?.id || "youtube";
    currentPlatform = platform;
    try { localStorage.setItem("rd_platform", platform); } catch { /* modo privado */ }
    const ch = channelById(platform) || { nombre: "Retrofuturo Digital", marca: "Retrofuturo" };

    clearTimeout(tvTimer);
    if (animate) switchOverlay.classList.add("show");

    videoShell.dataset.platform = platform;
    watermarkText.textContent = ch.nombre;
    $("onair-channel").textContent = ch.nombre;
    $("now-playing").hidden = true;
    updateChannelCards();

    setTimeout(() => {
        if (platform === "tv247")       playTv247();
        else if (platform === "twitch") { setIframe(buildTwitchUrl()); renderOnAirChannel(ch); }
        else if (platform === "youtube") { setIframe(buildYouTubeUrl()); renderOnAirChannel(ch); }
        else if (ch.kind === "directo") {
            const p = new URLSearchParams({ autoplay: "1", rel: "0", playsinline: "1", mute: CONFIG.youtube.mute ? "1" : "0" });
            if (ch.video) setIframe(`https://www.youtube.com/embed/${ch.video}?${p}`);
            else { p.set("channel", ch.canal); setIframe(`https://www.youtube.com/embed/live_stream?${p}`); }
            renderOnAirChannel(ch);
            $("now-title").textContent = ch.nombre;
            $("now-playing").hidden = false;
        }
        else if (platform === "envivo") {
            if (ch.transmitiendo) {
                const p = new URLSearchParams({ channel: ch.canal, autoplay: "1", rel: "0", playsinline: "1", mute: CONFIG.youtube.mute ? "1" : "0" });
                setIframe(`https://www.youtube.com/embed/live_stream?${p}`);
                renderOnAirChannel(ch);
            } else {
                const off = document.createElement("div");
                off.className = "off-air";
                const msg = document.createElement("p");
                msg.textContent = "No estamos transmitiendo en directo en este momento. Mientras tanto, mira Retrofuturo 24/7.";
                off.append(msg);
                $("video-inner").replaceChildren(off);
                renderOnAirChannel({ ...ch, descripcion: "Sin transmisión ahora" });
            }
        }
        else {
            setIframe(embedFor(ch));
            renderOnAirChannel(ch);
            $("now-title").textContent = ch.nombre;
            $("now-playing").hidden = false;
        }
        switchOverlay.classList.remove("show");
    }, animate ? 480 : 0);
}


// ═══════════════════════════════════════════
//  PUBLICIDAD (publicidad.json)
//  Todo va FUERA del reproductor de YouTube: tarjeta al lado del video,
//  patrocinador en el panel lateral y sección de servicios.
// ═══════════════════════════════════════════
let ads = null;
let adIndex = 0;
let adTimer = null;

const fmtPhone = (n) => String(n).replace(/\D/g, "").replace(/^57(?=\d{10}$)/, "").replace(/^(\d{3})(\d{3})(\d{4})$/, "$1 $2 $3");
const waLink = (num, text) => `https://wa.me/${String(num).replace(/\D/g, "")}${text ? "?text=" + encodeURIComponent(text) : ""}`;

async function loadAds() {
    try {
        const res = await fetch("publicidad.json", { cache: "no-cache" });
        if (!res.ok) return null;
        const data = await res.json();
        const list = (data.anuncios || [])
            .filter(a => a && a.activo !== false && a.marca && a.mensaje)
            .map(a => ({
                id: cleanId(a.id),
                marca: String(a.marca), mensaje: String(a.mensaje), detalle: String(a.detalle || ""),
                lema: String(a.lema || a.mensaje), accion: String(a.accion || "Escríbenos por WhatsApp"),
                telefonos: (Array.isArray(a.telefonos) ? a.telefonos : []).map(String).filter(t => /\d{7,}/.test(t)),
                whatsapp: String(a.whatsapp || "").replace(/\D/g, ""),
                textoWhatsapp: String(a.textoWhatsapp || ""),
                color: /^#[0-9a-f]{3,8}$/i.test(a.color || "") ? a.color : "var(--navy)",
            }));
        if (!list.length) return null;
        return {
            list,
            seconds: Math.min(Math.max(Number(data.segundosPorAnuncio) || 9, 4), 60),
            patrocinios: data.patrocinios || {},
            whatsappAnunciantes: String(data.whatsappAnunciantes || "").replace(/\D/g, ""),
        };
    } catch (e) {
        console.warn("[Publicidad] No se pudo leer publicidad.json", e);
        return null;
    }
}

function adNode(ad, compact) {
    const wrap = document.createElement(compact ? "div" : "article");
    wrap.className = compact ? "ad-item" : "service";
    wrap.style.setProperty("--ad-color", ad.color);
    if (!compact) wrap.setAttribute("role", "listitem");

    const brand = document.createElement(compact ? "strong" : "h3");
    brand.className = "ad-brand";
    brand.textContent = ad.marca;
    const msg = document.createElement("p");
    msg.className = "ad-msg";
    msg.textContent = ad.mensaje;
    wrap.append(brand, msg);

    if (!compact && ad.detalle) {
        const det = document.createElement("p");
        det.className = "service-detail";
        det.textContent = ad.detalle;
        wrap.append(det);
    }

    const actions = document.createElement("div");
    actions.className = "ad-actions";
    if (ad.whatsapp) {
        const wa = document.createElement("a");
        wa.className = "ad-wa";
        wa.href = waLink(ad.whatsapp, ad.textoWhatsapp);
        wa.target = "_blank";
        wa.rel = "noopener noreferrer";
        wa.textContent = "WhatsApp";
        actions.append(wa);
    }
    ad.telefonos.forEach((t, i) => {
        if (compact && i > 1) return;           // en la cinta caben hasta dos números
        const tel = document.createElement("a");
        tel.className = "ad-tel";
        tel.href = "tel:+57" + String(t).replace(/\D/g, "").replace(/^57/, "");
        tel.textContent = (compact ? "" : i === 0 ? "Llamar al " : "o al ") + fmtPhone(t);
        actions.append(tel);
    });
    wrap.append(actions);
    return wrap;
}

// Tarjeta de anuncio al lado del video, pensada para leerse de lejos:
// marca grande, lema corto, botón de acción y teléfonos en grande.
function adSpot(ad) {
    const el = (tag, cls, text) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    };
    const card = el("div", "spot ad-enter");
    card.style.setProperty("--ad-color", ad.color);

    const head = el("div", "spot-head");
    head.append(el("span", "", "Publicidad"));
    if (ads.list.length > 1) head.append(el("span", "spot-count", `${adIndex + 1} de ${ads.list.length}`));

    card.append(head, el("strong", "spot-brand", ad.marca), el("p", "spot-lema", ad.lema));

    if (ad.whatsapp) {
        const cta = el("a", "spot-cta");
        cta.href = waLink(ad.whatsapp, ad.textoWhatsapp);
        cta.target = "_blank";
        cta.rel = "noopener noreferrer";
        cta.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Zm0 1.8a7.2 7.2 0 1 1-3.7 13.4l-.3-.2-2.7.7.7-2.6-.2-.3A7.2 7.2 0 0 1 12 4.8Zm-3 3.6c-.2 0-.5 0-.7.3-.2.3-.9.9-.9 2.1s.9 2.4 1 2.6c.1.2 1.8 2.8 4.4 3.8 2.1.8 2.6.7 3 .6.5 0 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2l-.4-.3-1.7-.8c-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6 6 0 0 1-3-2.6c-.2-.4.2-.4.6-1.2.1-.1 0-.3 0-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4H9Z"/></svg>';
        cta.append(el("span", "", ad.accion));
        card.append(cta);
    }

    const tels = ad.telefonos.slice(0, 2);
    if (tels.length) {
        const row = el("div", "spot-tels");
        row.append(el("span", "spot-tels-label", "Llama al"));
        tels.forEach(t => {
            const a = el("a", "spot-tel", fmtPhone(t));
            a.href = "tel:+57" + String(t).replace(/\D/g, "").replace(/^57/, "");
            row.append(a);
        });
        card.append(row);
    }

    // Barra que muestra cuánto falta para el siguiente anuncio
    if (ads.list.length > 1) {
        const bar = el("div", "spot-bar");
        const fill = el("span");
        fill.style.animationDuration = ads.seconds + "s";
        bar.append(fill);
        card.append(bar);
    }
    return card;
}

function showAd(i) {
    const slot = $("ad-slot");
    if (!ads || !slot) return;
    adIndex = (i + ads.list.length) % ads.list.length;
    slot.replaceChildren(adSpot(ads.list[adIndex]));
}

function startAdTicker() {
    clearInterval(adTimer);
    if (!ads || ads.list.length < 2) return;
    // La barra vuelve a empezar junto con el reloj (p. ej. después de pausar)
    const fill = document.querySelector("#ad-slot .spot-bar span");
    if (fill) { fill.style.animationName = "none"; void fill.offsetWidth; fill.style.animationName = ""; }
    adTimer = setInterval(() => showAd(adIndex + 1), ads.seconds * 1000);
}

function renderServices() {
    const grid = $("services-grid");
    if (!grid || !ads) return;
    // Un anuncio por marca+mensaje; se muestran todos
    grid.replaceChildren(...ads.list.map(a => adNode(a, false)));
    $("servicios").hidden = false;
    if (ads.whatsappAnunciantes) {
        $("btn-advertise").href = waLink(ads.whatsappAnunciantes, "Hola, quiero anunciar mi negocio en Retrofuturo Digital.");
    }
}

// "Presentado por …" para la franja que está al aire
function showSponsor(tituloFranja) {
    const box = $("onair-sponsor");
    if (!box) return;
    const ad = ads && tituloFranja ? ads.list.find(a => a.id === cleanId(ads.patrocinios[tituloFranja])) : null;
    if (!ad) { box.hidden = true; return; }
    box.replaceChildren();
    const small = document.createElement("span");
    small.className = "sponsor-label";
    small.textContent = "Presentado por";
    const name = document.createElement("strong");
    name.textContent = ad.marca;
    const msg = document.createElement("span");
    msg.className = "sponsor-msg";
    msg.textContent = ad.mensaje;
    box.append(small, name, msg);
    box.href = ad.whatsapp ? waLink(ad.whatsapp, ad.textoWhatsapp) : "#servicios";
    box.style.setProperty("--ad-color", ad.color);
    box.hidden = false;
}

async function initAds() {
    ads = await loadAds();
    if (!ads) return;
    $("ad-ticker").hidden = false;
    showAd(0);
    startAdTicker();
    // Pausar la rotación mientras la persona lee o toca un anuncio
    const t = $("ad-ticker");
    t.addEventListener("mouseenter", () => clearInterval(adTimer));
    t.addEventListener("mouseleave", startAdTicker);
    t.addEventListener("focusin", () => clearInterval(adTimer));
    t.addEventListener("focusout", startAdTicker);
    renderServices();
}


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
    grad.addColorStop(0, "rgba(47,99,184,0.18)");
    grad.addColorStop(1, "rgba(47,99,184,0)");
 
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
    chartCtx.strokeStyle = "#2F63B8";
    chartCtx.lineWidth   = 1.5;
    chartCtx.shadowColor = "transparent";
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

    // Contador de audiencia solo si hay servidor configurado
    if (CONFIG.wsUrl) {
        $("viewer-badge").hidden = false;
        $("audiencia").hidden = false;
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

    // Publicidad (no bloquea si falla)
    await initAds();

    // Programación y canales
    schedule = await loadSchedule();
    CHANNELS = buildChannels();
    renderChannelCards();
    if (!CHANNELS.length) {
        $("canales").hidden = true;
        $("video-inner").querySelector(".off-air p").textContent = "El canal no está transmitiendo en este momento. Vuelve pronto.";
    }

    let saved = null;
    try { saved = localStorage.getItem("rd_platform"); } catch { /* modo privado */ }
    const live = liveConfig();
    if (live?.transmitiendo) saved = "envivo";               // el directo tiene prioridad
    else if (saved === "envivo") saved = null;               // si no hay directo, no abrir una pantalla vacía
    if (CHANNELS.length) loadPlatform(saved || CHANNELS[0].id, false);
    renderGuide();
    setInterval(renderGuide, 30000);
})();
