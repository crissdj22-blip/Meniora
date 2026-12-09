# Pagos automáticos de Meniora (gratis)

Con esto, el cliente paga **dentro de la app** con el botón oficial de PayPal y su plan
se activa **al instante**. No tienes que generar ni enviar códigos.

```
Cliente pulsa "PayPal" → paga → servidor Cloudflare pregunta a PayPal si el pago es real
→ si es correcto, firma el código → la app se activa sola
```

Mientras no completes estos pasos, la app sigue con el sistema manual (PayPal.me + admin.html).

---

## Paso 1 · PayPal: crear la "app" de pagos (5 min)
Necesitas una **cuenta PayPal Business** (gratuita).

1. Entra en **https://developer.paypal.com** con tu cuenta PayPal Business.
2. Ve a **Apps & Credentials** y, arriba, cambia de **Sandbox** a **Live**.
3. Pulsa **Create App** → nombre: `Meniora` → tipo **Merchant** → **Create App**.
4. Verás dos datos:
   - **Client ID** → es público, **me lo puedes enviar**.
   - **Secret** → es privado, **no lo envíes a nadie**: lo pegarás tú en Cloudflare (paso 2).

## Paso 2 · Cloudflare: crear el servidor gratuito (10 min)
1. Crea una cuenta gratis en **https://dash.cloudflare.com/sign-up**.
2. Menú **Workers & Pages** → **Create** → **Create Worker** → nombre: `meniora-pagos` → **Deploy**.
3. Pulsa **Edit code**, borra todo el código de ejemplo y pega el contenido de
   **https://github.com/crissdj22-blip/Meniora/blob/main/worker/meniora-pagos.mjs**
   (botón **Raw** → seleccionar todo → copiar). Pulsa **Deploy**.
4. Ve a **Settings → Variables and Secrets** y añade estas 4:

   | Nombre | Tipo | Valor |
   |---|---|---|
   | `PAYPAL_CLIENT_ID` | Text | el Client ID del paso 1 |
   | `PAYPAL_SECRET` | **Secret** | el Secret del paso 1 |
   | `LICENSE_PRIVATE_JWK` | **Secret** | todo el contenido de tu archivo `slimsmart-clave-privada.json` |
   | `ALLOWED_ORIGIN` | Text | `https://crissdj22-blip.github.io` |

5. Pulsa **Deploy**. Copia la dirección del servidor (algo como `https://meniora-pagos.TU-USUARIO.workers.dev`).
6. Ábrela en el navegador: debe mostrar `"configured":true`.

## Paso 3 · Envíame dos datos
- El **Client ID** de PayPal.
- La **dirección** del servidor de Cloudflare.

Yo los pongo en `js/config.js` → `checkout`, lo pruebo y lo publico.

---

## Qué comprueba el servidor antes de activar un plan
- Que el pago **existe** en tu cuenta de PayPal y está **completado**.
- Que **no se ha devuelto** (reembolsos → no se activa).
- Que el importe es **exactamente** el de un plan, en euros.
- El plan dura desde el día del pago: pagar dos veces el mismo pago no alarga nada.

El servidor **no guarda datos**. Si un cliente pierde su código, escribe en la app el
número de transacción de su recibo de PayPal y se recupera solo.

## Si cambias precios
Cámbialos en `js/config.js` **y** en `worker/meniora-pagos.mjs` (y vuelve a pegarlo en
Cloudflare). Una prueba automática avisa si no coinciden.

## Coste
Cloudflare Workers gratis: 100.000 peticiones al día. PayPal cobra su comisión habitual por venta.
