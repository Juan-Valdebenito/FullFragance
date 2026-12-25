require('dotenv').config();
const { createTelegramApi, COMMANDS } = require('../src/services/telegram');

async function register({ env = process.env, api = createTelegramApi({ token: env.TELEGRAM_BOT_TOKEN }) } = {}) {
  const { BACKEND_PUBLIC_URL, TELEGRAM_WEBHOOK_SECRET, TELEGRAM_BOT_TOKEN } = env;
  if (!TELEGRAM_BOT_TOKEN || !/^[A-Za-z0-9_-]{1,256}$/.test(TELEGRAM_WEBHOOK_SECRET || '')) throw new Error('Configura TELEGRAM_BOT_TOKEN y TELEGRAM_WEBHOOK_SECRET (1–256 caracteres: letras, números, _ o -)');
  let url;
  try { url = new URL(BACKEND_PUBLIC_URL); } catch { throw new Error('Configura BACKEND_PUBLIC_URL con la URL pública HTTPS de Render'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('BACKEND_PUBLIC_URL debe ser un origen HTTPS sin ruta ni credenciales');
  await api('setWebhook', { url: `${url.origin}/api/telegram/webhook`, secret_token: TELEGRAM_WEBHOOK_SECRET, allowed_updates: ['message', 'channel_post'] });
  await api('setMyCommands', { commands: COMMANDS, language_code: 'es' });
  await api('setMyCommands', { commands: COMMANDS });
}
if (require.main === module) register().then(() => console.info('Webhook y comandos de FullFragance registrados.')).catch(() => { console.error('No se pudo registrar Telegram. Revisa las variables del backend y vuelve a ejecutar el comando.'); process.exitCode = 1; });
module.exports = { register };
