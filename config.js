// Configuração deste cliente. Para um cliente novo, troque só este arquivo (e o logo, se tiver).
window.CONFIG = {
  id: 'credito-facil',          // nome curto, sem espaço nem acento (separa os dados salvos de cada cliente)
  nome: 'Crédito Fácil',        // nome que aparece no site e na mensagem do WhatsApp
  whatsapp: '92993948866',      // WhatsApp do dono com DDD, ex.: '92999990000'
  cor: '#0f6b4f',               // cor principal do site
  logo: '',                     // arquivo do logo nesta pasta, ex.: 'logo.png' (vazio = só o nome)
  senhaDono: '1234',            // senha da área do dono (menu de 3 pontinhos)
  valores: [100, 200, 300, 500, 1000],
  planos: [
    { nome: 'Quinzenal', dias: 15, taxa: 40 },
    { nome: 'Mensal',    dias: 30, taxa: 60 }
  ]
};
