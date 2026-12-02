const $ = (id) => document.getElementById(id)
const enviar = (mensaje) => chrome.runtime.sendMessage(mensaje)

enviar({ tipo: 'config' }).then(({ data }) => {
  $('url').value = data.url
  $('clave').value = data.clave
})

$('guardar').addEventListener('click', async () => {
  $('guardar').disabled = true
  $('estado').textContent = 'Probando…'
  $('estado').className = ''
  const r = await enviar({ tipo: 'guardarConfig', url: $('url').value, clave: $('clave').value })
  $('guardar').disabled = false
  $('estado').textContent = r.ok ? `✓ Conectado: ${r.data.ofertas} ofertas en tu app.` : `✗ ${r.error}`
  $('estado').className = r.ok ? 'bien' : 'mal'
})
