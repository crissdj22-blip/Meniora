# Pagos automáticos de Meniora con Stripe (gratis)

Con esto, el cliente paga con el enlace de Stripe y **vuelve solo a Meniora con su plan
ya activado**. No tienes que generar ni enviar códigos.

```
Cliente pulsa "Pagar" → paga en Stripe → Stripe le devuelve a Meniora (?paid=cs_live_…)
→ la app pregunta a tu servidor de Cloudflare → el servidor comprueba la compra con Stripe
→ si es correcta, firma el código → la app se activa sola
```

Mientras no completes los pasos, la app sigue con el sistema manual (te llega el aviso de
Stripe y envías el código desde `admin.html`).

> 🔒 **Nunca envíes a nadie** (tampoco por chat) tu clave secreta de Stripe (`sk_live_…` /
> `rk_live_…`) ni tu archivo `slimsmart-clave-privada.json`. Solo se pegan en Cloudflare.

---

## Paso 1 · Stripe: crear una clave restringida de solo lectura (3 min)

1. En el Dashboard de Stripe: **Desarrolladores → Claves de API → Crear clave restringida**.
2. Nombre: `meniora-pagos`.
3. Permisos en **Lectura** (todo lo demás en **Ninguno**):
   - **Checkout Sessions**
   - **PaymentIntents**
   - **Charges** (Cargos)
   - **Products** y **Prices** (Productos y Precios)
4. **Crear clave** y copia la clave `rk_live_…` (la necesitas en el paso 2).

Esta clave solo puede *leer* compras: no puede cobrar, devolver ni mover dinero.

## Paso 2 · Cloudflare: crear el servidor gratuito (10 min)

1. Crea una cuenta gratuita en **https://dash.cloudflare.com/sign-up**.
2. Menú **Workers y Pages → Crear → Crear Worker** → nombre: `meniora-pagos` → **Implementar**.
3. Pulsa **Editar código**, borra todo y pega el contenido de
   [`worker/meniora-pagos.mjs`](worker/meniora-pagos.mjs)
   (versión en bruto: `https://raw.githubusercontent.com/crissdj22-blip/Meniora/main/worker/meniora-pagos.mjs`).
   Pulsa **Implementar**.
4. Ve a **Configuración → Variables y secretos** y añade:

   | Nombre | Tipo | Valor |
   |---|---|---|
   | `STRIPE_SECRET_KEY` | **Secreto** | la clave `rk_live_…` del paso 1 |
   | `LICENSE_PRIVATE_JWK` | **Secreto** | todo el contenido de tu archivo `slimsmart-clave-privada.json` |
   | `ALLOWED_ORIGIN` | Texto | `https://crissdj22-blip.github.io` |

5. Abre la dirección del Worker (algo como `https://meniora-pagos.TU-USUARIO.workers.dev`).
   Debe mostrar `"configured": true`.

## Paso 3 · Conectar la app

Pon esa dirección en `js/config.js`:

```js
checkout: {
  licenseApi: "https://meniora-pagos.TU-USUARIO.workers.dev"
},
```

(La dirección es pública, se puede compartir sin problema.)

## Paso 4 · Stripe: que el cliente vuelva a Meniora tras pagar

En cada uno de los **3 enlaces de pago** (Enlaces de pago → el enlace → **Editar**):

1. Pestaña **Después del pago** → **No mostrar página de confirmación** → **Redirigir a tu sitio web**.
2. Pega exactamente (incluido `{CHECKOUT_SESSION_ID}`, Stripe lo sustituye solo):

   ```
   https://crissdj22-blip.github.io/Meniora/?paid={CHECKOUT_SESSION_ID}
   ```
3. **Guardar**.

## Paso 5 · Probar

Compra tú el plan de 2,99 € con tu tarjeta: al terminar deberías volver a Meniora con
Premium activado. Después devuélvete el dinero en Stripe (**Pagos → el pago → Reembolsar**).

---

## Qué comprueba el servidor

- La compra existe en **tu** cuenta de Stripe, está **completa y pagada**.
- No se ha **devuelto** ni tiene una **disputa** abierta.
- Es exactamente **un** producto de un plan: por la clave de búsqueda del precio
  (`meniora_month`, `meniora_quarter`, `meniora_year`) o por su importe en euros
  (2,99 / 6,99 / 19,99).
- La fecha final se calcula desde el día del pago, así que pedir el código otra vez
  da siempre el mismo resultado (no se puede alargar el plan).

## Si algo falla

- **Sin conexión al volver de Stripe:** la compra queda guardada en el móvil y se activa
  sola la próxima vez que se abre Meniora.
- **El cliente pagó en Safari y usa Meniora instalada (iPhone):** en *Planes* pulsa
  **🔑 Copiar mi código** y lo pega en la app instalada.
- **Cambio de móvil o código perdido:** el cliente te escribe; buscas su pago en Stripe y
  le envías un código desde `admin.html` (con la misma fecha final).
- **Desactivar la automatización:** deja `licenseApi: ""` en `js/config.js`. Si los
  enlaces siguen redirigiendo a Meniora, la app muestra "Recibirás tu código por correo".
