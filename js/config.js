/* =====================================================================
 * Meniora — CONFIGURACIÓN DEL PROPIETARIO
 * Este es el ÚNICO archivo que necesitas editar para vender planes.
 * ===================================================================== */
(function (root) {
  const CONFIG = {
    appUrl: "https://crissdj22-blip.github.io/Meniora/",

    // Moneda y precios (pago único, SIN renovación automática).
    currency: "EUR",
    plans: {
      month:   { days: 30,  price: 2.99 },
      quarter: { days: 90,  price: 6.99 },
      year:    { days: 365, price: 19.99 }
    },

    // Enlaces de pago de UN SOLO PAGO (Stripe Payment Links, PayPal.me, Revolut, etc.).
    // Déjalo vacío ("") y el botón de pago aparecerá como "no disponible".
    // IMPORTANTE: configura los enlaces como pago único, nunca como suscripción.
    paymentLinks: {
      month: "https://paypal.me/MenioraApp/2.99EUR",
      quarter: "https://paypal.me/MenioraApp/6.99EUR",
      year: "https://paypal.me/MenioraApp/19.99EUR"
    },

    // PAGO AUTOMÁTICO (opcional). Con los dos campos rellenos, la app muestra el botón
    // oficial de PayPal y el plan se activa solo al pagar. Vacíos = sistema manual.
    //   paypalClientId: Client ID (Live) de tu app en developer.paypal.com (es público)
    //   licenseApi:     dirección de tu servidor en Cloudflare, p. ej. https://meniora-pagos.TU-USUARIO.workers.dev
    checkout: {
      paypalClientId: "",
      licenseApi: ""
    },

    // Correo al que el cliente puede escribir para recibir su código de activación.
    contactEmail: "meniora.app@proton.me",

    // Nombre del vendedor que aparece en los términos legales.
    sellerName: "Meniora",

    // Días antes del final del plan en los que se avisa al usuario.
    warnDays: [7, 3, 1],

    // Clave PÚBLICA para verificar los códigos de activación (ECDSA P-256).
    // Se genera en admin.html. La clave PRIVADA nunca se sube al repositorio.
    licensePublicKey: {"kty":"EC","crv":"P-256","x":"_ULXwojNZK9a0-Ioma1YHt3Xmz7BfyYHqIs_wy_Nlkg","y":"786CBnNM-YfsjnhARZyB7wl3uauZAZ4RsVgNL_KlFnk"}
  };

  root.SS_CONFIG = CONFIG;
  if (typeof module !== "undefined") module.exports = CONFIG;
})(typeof globalThis !== "undefined" ? globalThis : this);
