// Põe o tema que o cliente escolheu (claro ou escuro) antes de a página aparecer, para não piscar.
// Só carrega nas lojas que têm os dois temas. O botão fica no cardapio.js.
try {
  const tema = localStorage.getItem('cardapio-tema');
  if (tema === 'claro' || tema === 'escuro') document.documentElement.dataset.tema = tema;
} catch {
  // Navegador sem localStorage (aba anônima antiga): fica no tema da loja.
}
