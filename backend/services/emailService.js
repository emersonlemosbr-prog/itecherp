const { Resend } = require('resend');

/**
 * Serviço de E-mail — iTech ERP
 * Integração oficial com Resend para envio de e-mails transacionais.
 *
 * Variáveis de ambiente utilizadas:
 * - RESEND_API_KEY: Chave de API do Resend (obrigatória para envio real)
 * - EMAIL_FROM: Remetente configurado (ex: "iTechCloud <noreply@seudominio.com.br>")
 * - APP_BASE_URL: URL base pública do ERP (ex: "https://itechcloud.app")
 */

let resendClient = null;

function formatResendError(err) {
  if (!err) return 'unknown_error';
  const details = {
    name: err.name || null,
    message: err.message ? String(err.message).slice(0, 300) : null,
    statusCode: err.statusCode ?? null,
    status: err.status ?? null,
    code: err.code ?? null,
    cause: err.cause ? String(err.cause?.message || err.cause).slice(0, 200) : null,
    responseData: err.response?.data ? String(JSON.stringify(err.response.data)).slice(0, 300) : null,
  };
  return Object.entries(details)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${v}`)
    .join(' | ');
}

function getResendClient() {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    return null;
  }
  if (!resendClient) {
    resendClient = new Resend(apiKey.trim());
  }
  return resendClient;
}

/**
 * Envia um e-mail transacional via Resend.
 *
 * @param {Object} options
 * @param {string|string[]} options.to - Destinatário(s)
 * @param {string} options.subject - Assunto do e-mail
 * @param {string} options.html - Conteúdo HTML
 * @param {string} [options.text] - Conteúdo em texto puro
 * @param {string} [options.from] - Remetente opcional para sobrescrever o padrão
 * @returns {Promise<{ success: boolean, id?: string, simulated?: boolean, error?: string }>}
 */
async function sendEmail({ to, subject, html, text, from }) {
  let defaultFrom = process.env.EMAIL_FROM || 'iTechCloud <atendimento@itechcelulareinformatica.com.br>';
  // Se EMAIL_FROM ainda contiver a nomenclatura legada "iTech ERP", substitui preservando o endereço
  if (defaultFrom.includes('iTech ERP')) {
    defaultFrom = defaultFrom.replace('iTech ERP', 'iTechCloud');
  }
  const sender = (from && from.trim()) || defaultFrom;

  const client = getResendClient();

  // Modo Simulado: se a chave do Resend não estiver configurada ou for ambiente de teste/simulação explícita
  if (!client || process.env.NODE_ENV === 'test' || process.env.RESEND_SIMULATE === 'true') {
    // Alerta de segurança: em produção real, NUNCA considerar o modo simulado como envio bem-sucedido
    if (process.env.NODE_ENV === 'production') {
      console.error('[CRITICAL_EMAIL_CONFIG] RESEND_API_KEY não configurada no ambiente de produção. O e-mail não pôde ser enviado externamente.');
      return {
        success: false,
        error: 'Serviço de e-mail não configurado em produção.'
      };
    }

    if (process.env.NODE_ENV !== 'test') {
      console.log('----------------------------------------------------');
      console.log('[EMAIL_SERVICE] MODO SIMULADO ATIVO (Sem chamadas externas).');
      console.log(`[EMAIL_SERVICE] Destinatário: ${Array.isArray(to) ? to.join(', ') : to}`);
      console.log(`[EMAIL_SERVICE] Assunto: ${subject}`);
      console.log(`[EMAIL_SERVICE] Remetente: ${sender}`);
      console.log('----------------------------------------------------');
    }
    return {
      success: true,
      simulated: true,
      id: 'simulated_' + Date.now()
    };
  }

  try {
    const payload = {
      from: sender,
      to: Array.isArray(to) ? to : [to],
      subject,
      html,
      text: text || undefined
    };

    console.log('[EMAIL_SERVICE] Disparando envio via Resend para:', Array.isArray(to) ? to.join(', ') : to, '| Remetente:', sender);
    const response = await client.emails.send(payload);

    if (response.error) {
      console.error('[EMAIL_SERVICE_RESEND_ERROR] Erro retornado pela API do Resend:', formatResendError(response.error));
      return {
        success: false,
        error: response.error.message || 'Falha ao enviar e-mail via Resend'
      };
    }

    console.log('[EMAIL_SERVICE] E-mail aceito pelo Resend com sucesso. ID da mensagem:', response.data?.id);
    return {
      success: true,
      id: response.data?.id
    };
  } catch (err) {
    console.error('[EMAIL_SERVICE_UNEXPECTED_ERROR] Exceção na comunicação com o Resend:', formatResendError(err));
    return {
      success: false,
      error: 'Erro de comunicação com o provedor de e-mail.'
    };
  }
}

/**
 * Retorna a URL base do ERP formatada sem barra final.
 * Fallback seguro para o domínio oficial em produção caso não configurado.
 */
function getAppBaseUrl() {
  const envUrl = process.env.APP_BASE_URL;
  if (envUrl && envUrl.trim()) {
    const clean = envUrl.trim().replace(/\/+$/, '');
    // Se a variável de ambiente ainda contiver o domínio legado descontinuado:
    if (clean.includes('erp.itechcelulareinformatica.com.br') || clean.includes('itechcelulareinformatica.com.br')) {
      return 'https://itechcloud.app';
    }
    return clean;
  }
  return 'https://itechcloud.app';
}

/**
 * Retorna a URL pública oficial da logomarca do ERP.
 */
function getOfficialLogoUrl() {
  const envLogo = process.env.APP_LOGO_URL;
  if (envLogo && envLogo.trim()) {
    const cleanLogo = envLogo.trim();
    if (cleanLogo.includes('erp.itechcelulareinformatica.com.br') || cleanLogo.includes('itechcelulareinformatica.com.br')) {
      return `${getAppBaseUrl()}/itechcloud-logo-horizontal.png`;
    }
    return cleanLogo;
  }
  return `${getAppBaseUrl()}/itechcloud-logo-horizontal.png`;
}

/**
 * Envia o e-mail de boas-vindas e (quando aplicável) ativação de conta.
 */
async function sendWelcomeActivationEmail({ to, name, storeName, activationUrl, requiresActivation = true }) {
  const safeName = (name || storeName || 'lojista').replace(/[<>&"']/g, '');
  const logoUrl = getOfficialLogoUrl();
  const baseUrl = getAppBaseUrl();
  const targetUrl = requiresActivation ? activationUrl : `${baseUrl}/login`;
  const ctaLabel = requiresActivation ? 'ATIVAR MINHA CONTA' : 'ACESSAR MINHA CONTA';
  const subject = requiresActivation
    ? 'Bem-vindo ao iTech Cloud! Ative sua conta.'
    : 'Bem-vindo ao iTech Cloud!';

  const actionText = requiresActivation
    ? 'Para concluir seu cadastro, clique no botão abaixo e ative sua conta.'
    : 'Sua conta já foi verificada com segurança via Google e seu teste grátis de 15 dias está ativo.';

  const expiryNotice = requiresActivation
    ? '<p style="margin:20px 0 0;font-size:12px;line-height:1.5;color:#9CA3AF;">Este link de ativação é válido por 24 horas e pode ser utilizado apenas uma vez.</p>'
    : '';

  const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${subject}</title>
</head>
<body style="margin:0;padding:0;background-color:#0A0A0A;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#FFFFFF;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0A0A0A;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#111111;border:1px solid rgba(255,255,255,0.08);border-radius:16px;overflow:hidden;">
          <tr>
            <td align="center" style="padding:32px 24px 16px;">
              <img src="${logoUrl}" alt="iTech Cloud" style="max-width:220px;height:auto;display:block;border:0;" />
            </td>
          </tr>
          <tr>
            <td style="padding:16px 32px 32px;">
              <p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#FFFFFF;font-weight:600;">
                Olá, ${safeName}!
              </p>
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#D1D5DB;">
                Seja bem-vindo ao <strong style="color:#FFBE0B;">iTech Cloud</strong>!
              </p>
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#D1D5DB;">
                Sua jornada para administrar sua assistência técnica de forma mais simples e profissional começa agora.
              </p>
              <p style="margin:0 0 28px;font-size:15px;line-height:1.6;color:#D1D5DB;">
                ${actionText}
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center">
                    <a href="${targetUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#FFBE0B;color:#0A0A0A;font-size:14px;font-weight:700;text-decoration:none;padding:14px 28px;border-radius:9999px;letter-spacing:0.4px;">
                      ${ctaLabel}
                    </a>
                  </td>
                </tr>
              </table>
              ${expiryNotice}
              <p style="margin:24px 0 0;font-size:14px;line-height:1.6;color:#D1D5DB;">
                Estamos felizes em ter você conosco!
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();

  const text = [
    `Olá, ${safeName}!`,
    '',
    'Seja bem-vindo ao iTech Cloud!',
    '',
    'Sua jornada para administrar sua assistência técnica de forma mais simples e profissional começa agora.',
    '',
    actionText,
    '',
    `${ctaLabel}: ${targetUrl}`,
    '',
    'Estamos felizes em ter você conosco!'
  ].join('\n');

  return sendEmail({ to, subject, html, text });
}

module.exports = {
  sendEmail,
  sendWelcomeActivationEmail,
  getResendClient,
  getAppBaseUrl,
  getOfficialLogoUrl
};
