# 🌿 Meniora

Adelgaza con cabeza. Come equilibrado.

App web instalable (PWA) que funciona **sin conexión** en Android, iPhone y ordenador. No necesita servidor ni cuentas: todos los datos se guardan solo en el dispositivo del usuario.

## Funciones

| | Gratis | Premium (Mensual / Trimestral / Anual) |
|---|---|---|
| Calculadora de calorías, IMC, macros y agua | ✓ | ✓ |
| Registro diario: comidas, agua y peso | ✓ | ✓ |
| Menú ajustado a tus calorías | 3 días | 7 días |
| Lista de la compra semanal | | ✓ |
| SmartCoach personalizado | | ✓ |
| Gráfico de progreso | | ✓ |

- Idiomas: **español, rumano e inglés**. Funciona sin conexión. Modo oscuro automático.
- **Pago único, sin renovación automática.** La app avisa 7, 3 y 1 día antes del final (aviso emergente + banner + recordatorio opcional en el calendario). Al terminar vuelve sola al plan Gratis, sin cobros y conservando los datos.

## Pagos automáticos
Ver **[AUTOMATIZAR-PAGOS.md](AUTOMATIZAR-PAGOS.md)**: el cliente paga con el enlace de Stripe, vuelve a la app y su plan se activa al instante con un servidor gratuito de Cloudflare (`worker/meniora-pagos.mjs`). Mientras no se configure, funciona el sistema manual de abajo.

## Vender planes manualmente (sin servidor, sin coste fijo)

1. **Crea un enlace de pago único** por plan en tu proveedor (Stripe Payment Links, PayPal, Revolut…). Configúralo como *pago único*, nunca como suscripción.
2. Edita **`js/config.js`**: pega los enlaces en `paymentLinks`, pon tu `contactEmail`, `sellerName` y, si quieres, cambia los precios.
3. Cuando recibas un pago, abre **`/admin.html`** en tu navegador, carga tu archivo `slimsmart-clave-privada.json`, elige el plan y pulsa *Generar código*. Copia el mensaje (ya trae enlace + código + fecha de fin) y envíaselo al cliente.
4. El cliente abre el enlace o pega el código en **Planes → Tengo un código**. La app comprueba la firma digital sin conexión.

🔐 **La clave privada nunca se sube a GitHub** (está en `.gitignore`). Guárdala en un lugar seguro: quien la tenga puede crear códigos. Si la pierdes, en `admin.html` puedes generar unas nuevas.

Alternativa por terminal: `node tools/license-cli.js issue slimsmart-clave-privada.json quarter`.

**Límites honestos de este sistema sin servidor:** la activación es manual (tú envías el código tras cada pago); un usuario con conocimientos técnicos podría saltarse el bloqueo modificando la app o el reloj del dispositivo, y un código podría compartirse hasta su fecha de fin. Para automatizarlo más adelante se puede añadir un pequeño servidor (p. ej. Cloudflare Workers, plan gratuito) que reciba el aviso de pago y envíe el código solo.

## Probar en local

```bash
npm start            # abre http://localhost:8080
npm test             # pruebas de la lógica de cálculo
```

## Publicar gratis (GitHub Pages)

El repositorio es público y tiene GitHub Pages activado:
1. **Settings → Pages → Build and deployment → Source: "Deploy from a branch"**, rama `main`, carpeta `/ (root)`.
2. Cada cambio en `main` se publica en **https://crissdj22-blip.github.io/Meniora/** en 1–2 minutos.
3. En el móvil: abre el enlace → **"Instalar app"** (Android/Chrome) o **Compartir → Añadir a pantalla de inicio** (iPhone/Safari).

> En iPhone, la app instalada en la pantalla de inicio tiene su propio almacenamiento: para activar Premium allí, pega el código dentro de la app (el enlace abre Safari).

### Google Play (opcional)
Con la web publicada, ve a <https://www.pwabuilder.com>, pega la URL y genera el paquete Android para subirlo a Play Console (cuenta de desarrollador: 25 $ una vez). Ten en cuenta que Google Play exige su propio sistema de cobro para contenido digital dentro de apps.

## Estructura

```
index.html            interfaz
css/styles.css        estilos (claro/oscuro)
js/data.js            alimentos (kcal/macros por 100 g), plantillas de menú y platos
js/platos-img.js      foto de cada plato incrustada (ver img/CREDITOS.md)
js/calc.js            cálculos (probados en tests/)
js/config.js          ⚙️ precios, enlaces de pago, correo, clave pública
js/license.js         códigos de activación firmados (ECDSA P-256)
js/i18n-plans.js      textos de planes y avisos es/ro/en
admin.html            panel del propietario para generar códigos
legal.html            términos y privacidad (es/ro/en)
tools/license-cli.js  generar claves/códigos desde terminal
js/i18n.js            textos es/ro/en
js/app.js             lógica de la interfaz y almacenamiento local
sw.js                 funcionamiento sin conexión
manifest.webmanifest  datos de instalación
```

## Aviso

Valores estimativos con fines informativos. No sustituyen el consejo de un médico o dietista-nutricionista.

## Protección

- **Datos de los usuarios:** copia de seguridad automática en el móvil, recuperación si los datos se dañan y saneado al cargar. Una actualización nunca borra el perfil, el historial ni un plan pagado.
- **Errores:** si algo falla, la app muestra "Recargar" (en 3 idiomas) en lugar de una pantalla rota.
- **Actualizaciones:** antes de cada cambio, GitHub ejecuta pruebas que comprueban cálculos, códigos de activación, los 3 idiomas, el modo sin conexión, la configuración de pagos y que no se suba ninguna clave privada.
- **Autoría:** © 2026 Meniora. Todos los derechos reservados (ver `LICENSE`).

