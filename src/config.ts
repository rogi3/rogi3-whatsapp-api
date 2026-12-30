// Confere o .env na inicialização. Mostra só o NOME do que falta, nunca o valor.
export function avisosDeConfiguracao(env: Record<string, string | undefined>): string[] {
  const avisos: string[] = [];
  const falta = (nome: string, efeito: string) => { if (!env[nome]) avisos.push(`Falta ${nome}: ${efeito}`); };
  falta("VERIFY_TOKEN", "a Meta não vai conseguir verificar o webhook.");
  falta("APP_SECRET", "as mensagens do WhatsApp serão recusadas (assinatura).");
  falta("WHATSAPP_TOKEN", "o WhatsApp não envia respostas.");
  falta("WHATSAPP_PHONE_ID", "o WhatsApp não envia respostas.");
  falta("INSTAGRAM_TOKEN", "o Instagram não envia respostas (ignore se não for usar).");
  if ((env.PAINEL_SENHA ?? "").length < 8) avisos.push("PAINEL_SENHA ausente ou com menos de 8 caracteres: o painel fica bloqueado.");
  return avisos;
}
