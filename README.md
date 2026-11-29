# 📺 Retrofuturo Digital — TV Online

Bienvenidos a **Retrofuturo Digital**: tu TV online con contenido exclusivo, entretenimiento sin límites y programación en vivo. ¡Conéctate, disfruta y comparte la experiencia!

**Sitio:** https://jonhota77.github.io/Jonhota77canaltv.github.io/
Por **Jonh Jota Soluciones** · Ipiales, Nariño, Colombia.

---

## Archivos

| Archivo | Para qué sirve |
|---|---|
| `index.html` | Estructura de la página y la vista previa al compartir (Open Graph). |
| `styles.css` | Diseño. |
| `script.js` | **Configuración** (bloque `CONFIG` arriba) y lógica del reproductor. |
| `programacion.json` | **Parrilla del canal TV 24/7** (películas y programas). |
| `assets/` | Ícono, imagen para redes (`og-image.png`) y código QR (`qr-canal.png`). |
| `server.py` | Opcional: contador de espectadores en tiempo real + alertas por Telegram. |

---

## Canales (sección "Canales" de la página)
Además de **Retrofuturo 24/7** (la parrilla por franjas), en `programacion.json` → `canales` puedes agregar canales temáticos. Cada uno lleva `id`, `marca` (lo que se lee grande en su placa), `nombre`, `descripcion`, `fuente`, `color` y un `canal` (ID UC...) o `lista` de YouTube. Para ocultar uno sin borrarlo: `"activo": false`.

## Transmitir en vivo desde tu canal de YouTube
1. En `programacion.json` → `enVivo` → `canal`, pon el ID de tu canal (empieza por `UC`). Se pone una sola vez.
2. Cuando vayas a transmitir: en GitHub abre `programacion.json`, pulsa el lápiz ✏️, cambia `"transmitiendo": false` por `true` y pulsa **Commit changes**. En 1 a 2 minutos todos los visitantes entran directo a tu transmisión.
3. Al terminar, vuelve a poner `false`.
Mientras está en `false`, la tarjeta "En vivo" aparece como "Sin transmisión ahora".

## Publicidad (`publicidad.json`)
- **anuncios**: cada anuncio tiene `marca`, `mensaje`, `detalle`, `telefonos`, `whatsapp` (con 57 adelante) y `textoWhatsapp` (el mensaje que se escribe solo al abrir WhatsApp). Rotan en la cinta debajo del video y aparecen en "Servicios que te recomendamos".
- **patrocinios**: une el título de una franja con un anuncio, por ejemplo `"Noche de acción": "gps"`. Se muestra como "Presentado por…" en el panel "En vivo ahora".
- Para quitar un anuncio sin borrarlo: `"activo": false`.
- ⚠️ Regla de YouTube: nada puede ir **encima** del reproductor. Por eso toda la publicidad va alrededor del video.

## 1. Tres formas de poner contenido en el canal

### A) Lista de reproducción de YouTube (la más fácil)
1. En YouTube Studio sube tus videos y crea una **lista de reproducción pública o no listada**.
2. Copia el ID de la lista (lo que va después de `list=` en la URL).
3. En `script.js` → `CONFIG.youtube`:
   ```js
   modo: "playlist",
   playlistId: "PLxxxxxxxxxxxx",
   ```
La lista se repite en bucle sola.

### B) Transmisión en vivo (OBS → YouTube)
1. Instala **OBS Studio** (gratis). En YouTube Studio → *Emitir en directo* copia la **clave de transmisión**.
2. En OBS: *Ajustes → Emisión → Servicio: YouTube* y pega la clave. Agrega tus fuentes (cámara, pantalla, videos) e *Iniciar transmisión*.
3. En `script.js`:
   ```js
   modo: "live",
   channelId: "UCxxxxxxxxxxxx",   // ID de tu canal
   ```
La página mostrará automáticamente lo que estés transmitiendo en ese momento.

### C) Canal TV 24/7 por franjas horarias (`programacion.json`) — **modo actual**
Como la TV real: según la hora de Colombia se muestra un canal oficial de YouTube o una lista de reproducción.
```json
{ "desde": "06:00", "hasta": "12:00", "titulo": "Documentales", "genero": "DOCUMENTAL", "canal": "UCxxxx" }
{ "desde": "20:00", "hasta": "00:00", "titulo": "Noche de acción", "genero": "ACCIÓN", "lista": "PLxxxx" }
```
- `canal`: ID del canal (empieza por `UC`); se muestran sus videos subidos.
- `lista`: ID de una lista de reproducción (lo que va después de `list=`). Puedes crear listas en tu cuenta de YouTube con videos de canales oficiales.
- Si dos franjas se cruzan, gana la que está más abajo en el archivo.
- Fuera de cualquier franja se muestra `porDefecto`.

### D) Parrilla exacta con archivos de video (modo `items`)
Si en vez de `franjas` el archivo tiene `items`, funciona con programas de duración exacta:
Funciona como un canal de TV real **sin servidor**: todos ven lo mismo a la misma hora y la guía muestra “Ahora” y “A continuación”.
Cada programa:
```json
{ "titulo": "Nombre", "tipo": "youtube", "id": "ID_DEL_VIDEO", "duracion": "1:32:05" }
{ "titulo": "Nombre", "tipo": "video",   "url": "https://.../archivo.mp4", "duracion": "1:28:00" }
```
- `duracion` debe ser la **exacta** (H:MM:SS); si no coincide, el canal se desfasa.
- `"activo": false` oculta un programa sin borrarlo.
- Cuando `items` tiene al menos un programa, aparecen el botón **TV 24/7** y la pestaña **Programación**.

## 2. ⚠️ Qué películas se pueden transmitir (legal)
> Películas en **español**: casi no hay de dominio público y los doblajes tienen derechos propios. Lo legal es mostrar canales oficiales de YouTube que tienen la licencia (p. ej. Cinetel Multimedia, DW Documental) mediante el reproductor de YouTube, sin descargar ni volver a subir nada.

Transmitir películas comerciales sin licencia viola derechos de autor: YouTube las bloquea, da *strikes* y puede cerrar el canal. Contenido que **sí** puedes usar:
- **Tu propio contenido** (programas, entrevistas, música propia, eventos locales con permiso).
- **Dominio público:** películas clásicas cuyos derechos expiraron. La colección *Feature Films* de **archive.org** tiene muchas; revisa la licencia de cada una.
- **Creative Commons** que permitan uso (revisa si exige atribución o prohíbe uso comercial).
- Contenido con **licencia o permiso escrito** del dueño.

## 3. Compartir en redes
- La pestaña **Compartir** tiene botones de WhatsApp, Facebook, X, Telegram, copiar enlace y (en celular) el menú nativo para Instagram/TikTok/Messenger.
- Al pegar el enlace en cualquier red aparece la tarjeta con imagen (`assets/og-image.png`). Si Facebook muestra una vista vieja, usa el *Sharing Debugger* de Facebook y pulsa “Volver a extraer”.
- `assets/qr-canal.png` es un código QR para afiches, volantes o el vehículo.
- Recomendado: crea páginas del canal en Facebook/Instagram/TikTok y publica clips cortos con el enlace.

## 4. Probar en tu PC
```bash
python -m http.server 8000
# abre http://localhost:8000
```
(Abrir `index.html` con doble clic no carga `programacion.json`.)

## 5. Contador de audiencia (opcional)
1. `pip install fastapi uvicorn websockets httpx`
2. Define las variables de entorno `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID` (nunca escribas el token en el código: este repo es público).
3. `python server.py` y exponlo con `ngrok http 8765`.
4. En `script.js` pon `wsUrl: "wss://TU-ID.ngrok-free.app/ws"` (con **wss**, porque la página usa https).
Si `wsUrl` está vacío, el contador se oculta.
