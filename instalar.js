// Registra o app e mostra o botão "Instalar app"
(()=>{
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
let pedido=null;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();pedido=e});
const instalado=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone;
const ios=/iphone|ipad|ipod/i.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1);
window.instalarApp=async aviso=>{
  if(pedido){pedido.prompt();await pedido.userChoice;pedido=null;return}
  aviso(ios?'No iPhone ou iPad: toque em Compartilhar e depois em "Adicionar à Tela de Início".':'No menu do navegador, escolha "Instalar app" ou "Adicionar à tela inicial". No computador, use o Chrome ou o Edge.');
};
window.estaInstalado=instalado;
})();
