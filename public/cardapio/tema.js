// Põe o tema que o cliente escolheu (claro ou escuro) antes de a página aparecer, para não piscar.
// Só carrega nas lojas que têm "coresEscuras" no arquivo de dados. O botão fica no cardapio.js.
try {
  if (localStorage.getItem('cardapio-tema') === 'escuro') document.documentElement.dataset.tema = 'escuro';
} catch {
  // Navegador sem localStorage (aba anônima antiga): fica no tema da loja.
}
