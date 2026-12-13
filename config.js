// Configuração deste cliente. Para um cliente novo, troque só este arquivo (e o logo, se tiver).
window.CONFIG = {
  id: 'credito-facil',          // nome curto, sem espaço nem acento (separa os dados salvos de cada cliente)
  nome: 'Crédito Fácil',        // nome que aparece no site e na mensagem do WhatsApp
  whatsapp: '92993948866',      // WhatsApp do dono com DDD, ex.: '92999990000'
  cor: '#0f6b4f',               // cor principal do site
  logo: '',                     // arquivo do logo nesta pasta, ex.: 'logo.png' (vazio = só o nome)
  supabaseUrl: 'https://fxaoolnxelxjtgpfpihp.supabase.co',              // endereço do projeto no Supabase (guarda as fotos e o vídeo)
  supabaseChave: 'sb_publishable_aT-BlY0TA85AlRrcEvC4Uw_qLfqqWmE',            // chave pública do Supabase (anon / publishable)
  bucket: 'pedidos',            // pasta de arquivos no Supabase
  senhaDono: '1234',            // senha da área do dono (menu de 3 pontinhos)
  compraPercentual: 35,         // Compra de veículo: quantos % ABAIXO da tabela FIPE pagamos (35 = paga 65% da FIPE)
  valores: [100, 200, 300, 500, 1000],
  planos: [
    { nome: 'Quinzenal', dias: 15, taxa: 40 },
    { nome: 'Mensal',    dias: 30, taxa: 60 }
  ]
};
