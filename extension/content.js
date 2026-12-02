/**
 * Asistente de postulación dentro de la página del portal.
 *
 * Muestra un botón flotante «✦ Mis Ofertas». Al abrirlo:
 *  1. Reconoce a qué oferta de tu app corresponde la página (por el título del
 *     puesto y la empresa); si duda, te deja elegirla.
 *  2. Trae lo que preparaste en la app: respuestas a las preguntas y CV adaptado.
 *  3. Rellena las preguntas del formulario y adjunta el PDF en el campo de
 *     archivo, sin pulsar nunca el botón de enviar: eso lo haces tú.
 *  4. Marca la oferta como postulada en la app.
 *
 * Los portales cambian su maquetación a menudo, así que no se depende de
 * selectores concretos: las preguntas se emparejan con los campos por el texto
 * de su etiqueta. Si un campo no se reconoce, haz clic en él y usa «Pegar aquí».
 */
;(() => {
  if (window.top !== window || document.getElementById('mis-ofertas-raiz')) return

  /* ------------------------------ Utilidades ------------------------------ */

  const enviar = (mensaje) =>
    new Promise((resolver, rechazar) =>
      chrome.runtime.sendMessage(mensaje, (r) => {
        if (chrome.runtime.lastError) return rechazar(new Error(chrome.runtime.lastError.message))
        if (!r?.ok) return rechazar(new Error(r?.error || 'Error desconocido'))
        resolver(r.data)
      }),
    )

  const normalizar = (texto) =>
    (texto || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()

  const PALABRAS_VACIAS = new Set(
    'de la el en y a los las del con por para un una su sus que se es al lo o tu te mi'.split(' '),
  )
  const palabras = (texto) =>
    normalizar(texto)
      .split(' ')
      .filter((p) => p.length > 1 && !PALABRAS_VACIAS.has(p))

  /** Proporción de palabras de `a` que aparecen en `b` (0..1). */
  const parecido = (a, b) => {
    const pa = palabras(a)
    if (pa.length === 0) return 0
    const pb = new Set(palabras(b))
    return pa.filter((p) => pb.has(p)).length / pa.length
  }

  const visible = (el) => {
    const r = el.getBoundingClientRect()
    const estilo = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && estilo.visibility !== 'hidden' && estilo.display !== 'none'
  }

  /* ------------------------- Reconocer la oferta -------------------------- */

  const tituloDeLaPagina = () =>
    [...document.querySelectorAll('h1')].map((h) => h.innerText).find((t) => t && t.trim()) ||
    document.title

  const rutaDe = (url) => {
    try {
      return url ? new URL(url).pathname : ''
    } catch {
      return ''
    }
  }

  /** Puntúa cada oferta de la app contra la página y devuelve la mejor. */
  function mejorCoincidencia(ofertas) {
    const titulo = tituloDeLaPagina()
    const cuerpo = normalizar(document.body.innerText.slice(0, 8000))
    let mejor = null
    let puntos = 0
    for (const oferta of ofertas) {
      let p = parecido(oferta.puesto, titulo) * 0.7 + parecido(titulo, oferta.puesto) * 0.3
      if (cuerpo.includes(normalizar(oferta.empresa))) p += 0.35
      if (rutaDe(oferta.url).length > 5 && location.href.includes(rutaDe(oferta.url))) p += 1
      if (p > puntos) {
        puntos = p
        mejor = oferta
      }
    }
    return puntos >= 0.6 ? mejor : null
  }

  /* ------------------------- Campos del formulario ------------------------ */

  const SELECTOR_CAMPOS =
    'textarea, input[type="text"], input[type="number"], input[type="tel"], input[type="url"], input:not([type])'

  /** Texto de la pregunta asociada a un campo, mirando etiqueta y alrededores. */
  function textoDelCampo(el) {
    const partes = []
    if (el.id) {
      const etiqueta = document.querySelector(`label[for="${CSS.escape(el.id)}"]`)
      if (etiqueta) partes.push(etiqueta.innerText)
    }
    const envolvente = el.closest('label')
    if (envolvente) partes.push(envolvente.innerText)
    for (const id of (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)) {
      partes.push(document.getElementById(id)?.innerText || '')
    }
    partes.push(el.getAttribute('aria-label') || '', el.placeholder || '', el.name || '')
    // Sin etiqueta formal: el texto del bloque más cercano que lo contiene.
    let nodo = el.parentElement
    for (let i = 0; i < 4 && nodo; i++, nodo = nodo.parentElement) {
      const texto = (nodo.innerText || '').trim()
      if (texto.length > 8 && texto.length < 400) {
        partes.push(texto)
        break
      }
    }
    return partes.join(' ')
  }

  /** Escribe en un campo de forma que React/Angular se enteren del cambio. */
  function escribir(el, valor) {
    const prototipo =
      el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototipo, 'value').set.call(el, valor)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    el.style.outline = '2px solid #8b5cf6'
    setTimeout(() => (el.style.outline = ''), 2500)
  }

  /** Empareja cada pregunta con el campo cuya etiqueta más se le parece. */
  function rellenarTodo(preguntas) {
    const campos = [...document.querySelectorAll(SELECTOR_CAMPOS)].filter(
      (el) => visible(el) && !el.disabled && !el.readOnly && !raiz.contains(el),
    )
    const usados = new Set()
    let rellenados = 0
    for (const { pregunta, respuesta } of preguntas) {
      if (!respuesta.trim()) continue
      let mejor = null
      let puntos = 0
      for (const campo of campos) {
        if (usados.has(campo)) continue
        const p = parecido(pregunta, textoDelCampo(campo))
        if (p > puntos) {
          puntos = p
          mejor = campo
        }
      }
      if (mejor && puntos >= 0.5) {
        usados.add(mejor)
        escribir(mejor, respuesta)
        rellenados++
      }
    }
    return rellenados
  }

  /* ------------------- Pregunta que muestra la página -------------------- */

  /*
   * Portales como Computrabajo hacen las preguntas de una en una, como en un
   * chat, y no se conocen de antemano. Se lee la que está en pantalla: el texto
   * visible que termina en «?», dando prioridad al de letra más grande (el
   * título de la pregunta frente a textos de ayuda).
   */
  function preguntaDeLaPagina() {
    const recorrido = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    let mejor = null
    let tamanoMejor = 0
    for (let nodo = recorrido.nextNode(); nodo; nodo = recorrido.nextNode()) {
      const texto = nodo.textContent.replace(/\s+/g, ' ').trim()
      if (texto.length < 10 || texto.length > 300 || !texto.endsWith('?')) continue
      const el = nodo.parentElement
      if (!el || raiz.contains(el) || el.closest('textarea, input, select, option')) continue
      const r = el.getBoundingClientRect()
      const enPantalla = r.bottom > 0 && r.top < innerHeight && r.width > 0
      if (!enPantalla || !visible(el)) continue
      const tamano = parseFloat(getComputedStyle(el).fontSize) || 0
      if (tamano >= tamanoMejor) {
        tamanoMejor = tamano
        mejor = { texto, el }
      }
    }
    return mejor
  }

  /** Campo de respuesta de la pregunta: el más cercano por debajo de ella. */
  function campoDeRespuesta(elPregunta) {
    const campos = [...document.querySelectorAll(SELECTOR_CAMPOS)].filter(
      (el) => visible(el) && !el.disabled && !el.readOnly && !raiz.contains(el),
    )
    const arriba = elPregunta?.getBoundingClientRect().top ?? -Infinity
    const debajo = campos
      .map((el) => ({ el, top: el.getBoundingClientRect().top }))
      .filter(({ top }) => top >= arriba)
      .sort((a, b) => a.top - b.top)
    // Se prefiere un área de texto: los <input> cercanos suelen ser buscadores.
    return (
      debajo.find(({ el }) => el instanceof HTMLTextAreaElement)?.el ||
      debajo[0]?.el ||
      (ultimoCampo && document.contains(ultimoCampo) ? ultimoCampo : null)
    )
  }

  // El último campo del portal en el que hiciste clic, para «Pegar aquí».
  let ultimoCampo = null
  document.addEventListener(
    'focusin',
    (e) => {
      const el = e.target
      if (el instanceof HTMLElement && el.matches(SELECTOR_CAMPOS) && !raiz.contains(el)) {
        ultimoCampo = el
      }
    },
    true,
  )

  /** Pone el PDF en el campo de archivo del portal, como si lo eligieras tú. */
  function adjuntar(nombre, base64) {
    const entradas = [...document.querySelectorAll('input[type="file"]')]
    if (entradas.length === 0) return false
    const entrada =
      entradas.find((e) => /pdf|application/i.test(e.accept || '')) ||
      entradas.find((e) => /cv|curr|hoja|resume/i.test(textoDelCampo(e))) ||
      entradas[0]
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const transferencia = new DataTransfer()
    transferencia.items.add(new File([bytes], nombre, { type: 'application/pdf' }))
    entrada.files = transferencia.files
    entrada.dispatchEvent(new Event('input', { bubbles: true }))
    entrada.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }

  /* --------------------------------- Vista -------------------------------- */

  const raiz = document.createElement('div')
  raiz.id = 'mis-ofertas-raiz'
  const sombra = raiz.attachShadow({ mode: 'open' })
  sombra.innerHTML = `
    <style>
      :host { all: initial; }
      * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
      .flotante { position: fixed; right: 18px; bottom: 18px; z-index: 2147483647; border: 0; border-radius: 999px;
        padding: 11px 16px; background: linear-gradient(90deg,#7c3aed,#c026d3); color: #fff; font-weight: 600;
        font-size: 14px; cursor: pointer; box-shadow: 0 8px 24px rgba(0,0,0,.35); }
      .panel { position: fixed; right: 18px; bottom: 70px; z-index: 2147483647; width: 380px; max-height: 75vh;
        overflow-y: auto; background: #110c1d; color: #ece7f7; border: 1px solid #2f2645; border-radius: 16px;
        padding: 14px; font-size: 13px; box-shadow: 0 16px 40px rgba(0,0,0,.45); }
      .oculto { display: none; }
      h2 { font-size: 14px; margin: 0 0 2px; color: #fff; }
      .sub { color: #a69cbf; font-size: 12px; margin-bottom: 10px; }
      select, textarea { width: 100%; border-radius: 8px; border: 1px solid #3a3150; background: #1a1428; color: #fff;
        padding: 7px 8px; font-size: 12px; }
      textarea { min-height: 64px; resize: vertical; }
      button.b { border: 1px solid #3a3150; background: #1f1830; color: #e9e4f5; border-radius: 8px; padding: 6px 10px;
        font-size: 12px; cursor: pointer; }
      button.b:hover { background: #2a2140; }
      button.p { background: #7c3aed; border-color: #7c3aed; color: #fff; font-weight: 600; }
      .fila { display: flex; gap: 6px; flex-wrap: wrap; margin: 8px 0; }
      .pregunta { border-top: 1px solid #2a2140; padding-top: 8px; margin-top: 8px; }
      .pregunta b { display: block; margin-bottom: 4px; color: #d8d0ec; font-size: 12px; }
      .msg { margin: 8px 0; padding: 7px 9px; border-radius: 8px; font-size: 12px; }
      .ok { background: rgba(16,185,129,.12); color: #6ee7b7; }
      .err { background: rgba(244,63,94,.12); color: #fda4af; }
      a { color: #c4b5fd; }
      .detalle { margin-top: 8px; padding: 8px 9px; border-radius: 8px; background: #1a1428; color: #c9c0de;
        font-size: 12px; line-height: 1.5; }
      .pagina { margin-top: 10px; padding: 9px; border: 1px solid #5b3fa3; border-radius: 10px; background: #1a1230; }
      .pagina b { display: block; margin-bottom: 5px; color: #e4d9ff; font-size: 12px; }
      .detalle b { color: #fff; } .detalle div { color: #a69cbf; margin-top: 3px; }
    </style>
    <button class="flotante" title="Asistente de postulación">✦ Mis Ofertas</button>
    <div class="panel oculto"></div>`
  document.documentElement.appendChild(raiz)

  const boton = sombra.querySelector('.flotante')
  const panel = sombra.querySelector('.panel')
  const escapar = (t) =>
    String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

  let ofertas = []
  let actual = null
  let preparacion = null
  let mensaje = null
  let preguntaPagina = ''
  let respondiendo = false

  const avisar = (texto, tipo = 'ok') => {
    mensaje = { texto, tipo }
    pintar()
  }

  async function elegir(oferta) {
    actual = oferta
    preparacion = null
    mensaje = null
    pintar()
    if (!oferta) return
    // Se recuerda la oferta: en la página del perfil (donde Computrabajo deja
    // subir el CV) no hay título de oferta con el que reconocerla.
    void chrome.storage.local.set({ ultimaOferta: { id: oferta.id, fecha: Date.now() } })
    try {
      preparacion = await enviar({ tipo: 'preparacion', ofertaId: oferta.id })
    } catch (e) {
      mensaje = { texto: e.message, tipo: 'err' }
    }
    pintar()
  }

  /** La última oferta con la que trabajaste, si fue hace menos de 3 horas. */
  async function ofertaReciente() {
    const { ultimaOferta } = await chrome.storage.local.get('ultimaOferta')
    if (!ultimaOferta || Date.now() - ultimaOferta.fecha > 3 * 60 * 60 * 1000) return null
    return ofertas.find((o) => o.id === ultimaOferta.id) || null
  }

  /** Descarga el PDF al equipo, para subirlo a mano donde el portal lo pida. */
  function descargar(nombre, base64) {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
    const enlace = document.createElement('a')
    enlace.href = url
    enlace.download = nombre
    document.body.appendChild(enlace)
    enlace.click()
    enlace.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  async function abrir() {
    panel.classList.toggle('oculto')
    if (panel.classList.contains('oculto') || ofertas.length) return pintar()
    panel.innerHTML = '<div class="sub">Cargando tus ofertas…</div>'
    try {
      ofertas = await enviar({ tipo: 'ofertas' })
      await elegir(mejorCoincidencia(ofertas) || (await ofertaReciente()))
    } catch (e) {
      panel.innerHTML = `<div class="msg err">${escapar(e.message)}</div>`
    }
  }

  function pintar() {
    if (panel.classList.contains('oculto') || !ofertas.length) return
    const opciones = ofertas
      .filter((o) => o.estado !== 'descartada')
      .map(
        (o) =>
          `<option value="${escapar(o.id)}" ${o.id === actual?.id ? 'selected' : ''}>${escapar(
            [o.puesto, o.empresa, o.ubicacion].filter(Boolean).join(' — '),
          )}</option>`,
      )
      .join('')

    const preguntas = preparacion?.preguntas || []
    panel.innerHTML = `
      <h2>✦ Postular con Mis Ofertas</h2>
      <div class="sub">${
        actual
          ? 'Oferta reconocida. Si no es esta, elige otra:'
          : 'No reconocí la oferta de esta página. Elígela:'
      }</div>
      <select class="selector"><option value="">— Elige la oferta —</option>${opciones}</select>
      ${
        actual
          ? `<div class="detalle">🏢 <b>${escapar(actual.empresa)}</b>${[
              actual.ubicacion && `📍 ${actual.ubicacion}`,
              actual.modalidad && `🏠 ${actual.modalidad}`,
              actual.jornada && `🕒 ${actual.jornada}`,
              actual.salario && `💰 ${actual.salario}`,
            ]
              .filter(Boolean)
              .map((d) => ` · ${escapar(d)}`)
              .join('')}${actual.resumen ? `<div>${escapar(actual.resumen)}</div>` : ''}</div>`
          : ''
      }
      ${mensaje ? `<div class="msg ${mensaje.tipo}">${escapar(mensaje.texto)}</div>` : ''}
      ${
        !actual
          ? ''
          : !preparacion
            ? '<div class="sub" style="margin-top:8px">Cargando lo preparado…</div>'
            : `
        <div class="pagina">
          <b>Pregunta que aparece en la página</b>
          <textarea data-campo="pregunta-pagina" placeholder="Pulsa «Leer pregunta» o escríbela aquí">${escapar(preguntaPagina)}</textarea>
          <div class="fila">
            <button class="b" data-accion="leer">🔍 Leer pregunta</button>
            <button class="b p" data-accion="responder" ${respondiendo ? 'disabled' : ''}>${
              respondiendo ? 'Redactando… (hasta 1 min)' : '✦ Responder con IA y pegar'
            }</button>
          </div>
        </div>
        <div class="fila">
          <button class="b" data-accion="todo">Rellenar todo</button>
          <button class="b" data-accion="cv" ${preparacion.cv ? '' : 'disabled title="Adapta el CV en la app primero"'}>📎 Adjuntar CV adaptado</button>
          <button class="b" data-accion="postulada">✓ Ya postulé</button>
        </div>
        ${
          preguntas.length
            ? preguntas
                .map(
                  (p, i) => `
          <div class="pregunta">
            <b>${escapar(p.pregunta)}</b>
            <textarea data-indice="${i}">${escapar(p.respuesta)}</textarea>
            <div class="fila">
              <button class="b" data-accion="pegar" data-indice="${i}">Pegar en el campo elegido</button>
              <button class="b" data-accion="copiar" data-indice="${i}">Copiar</button>
            </div>
          </div>`,
                )
                .join('')
            : '<div class="sub" style="margin-top:8px">No hay respuestas preparadas. Pega las preguntas del formulario en el paso 3 de tu app y vuelve a abrir este panel.</div>'
        }
        <div class="sub" style="margin-top:10px">Revisa el formulario y pulsa tú el botón de postular del portal. Si un campo no se rellenó, haz clic en él y usa «Pegar en el campo elegido».</div>`
      }`
  }

  panel.addEventListener('change', (e) => {
    if (e.target.classList.contains('selector')) {
      void elegir(ofertas.find((o) => o.id === e.target.value) || null)
    }
  })

  panel.addEventListener('input', (e) => {
    if (e.target.dataset?.campo === 'pregunta-pagina') preguntaPagina = e.target.value
    const i = e.target.dataset?.indice
    if (i !== undefined && preparacion) preparacion.preguntas[i].respuesta = e.target.value
  })

  panel.addEventListener('click', async (e) => {
    const destino = e.target.closest('[data-accion]')
    if (!destino || !actual || !preparacion) return
    const indice = destino.dataset.indice
    const pregunta = indice !== undefined ? preparacion.preguntas[indice] : null
    try {
      switch (destino.dataset.accion) {
        case 'leer': {
          const leida = preguntaDeLaPagina()
          if (leida) {
            preguntaPagina = leida.texto
            avisar('Pregunta leída. Pulsa «Responder con IA y pegar».')
          } else {
            avisar('No encontré ninguna pregunta en pantalla. Escríbela o pégala en el recuadro.', 'err')
          }
          break
        }
        case 'responder': {
          const leida = preguntaDeLaPagina()
          if (!preguntaPagina.trim()) preguntaPagina = leida?.texto || ''
          const texto = preguntaPagina.trim()
          if (!texto) {
            avisar('No encontré ninguna pregunta en pantalla. Escríbela o pégala en el recuadro.', 'err')
            break
          }
          // Se busca el campo ANTES de esperar a la IA, con la página tal cual.
          const campo = campoDeRespuesta(leida?.texto === texto ? leida.el : null)
          respondiendo = true
          avisar('Redactando la respuesta con tu CV y la oferta…')
          try {
            preparacion = await enviar({ tipo: 'responder', ofertaId: actual.id, pregunta: texto })
          } finally {
            respondiendo = false
          }
          const respuesta = preparacion.preguntas.find((p) => p.pregunta === texto)?.respuesta || ''
          if (!respuesta) {
            avisar('La IA no devolvió respuesta. Vuelve a intentarlo.', 'err')
          } else if (campo && document.contains(campo)) {
            escribir(campo, respuesta)
            preguntaPagina = ''
            avisar('Respuesta pegada en el formulario. Revísala y envíala en el portal; luego lee la siguiente pregunta.')
          } else {
            preguntaPagina = ''
            avisar('Respuesta lista (abajo en la lista). Haz clic en el campo del portal y usa «Pegar en el campo elegido».')
          }
          break
        }
        case 'todo': {
          const n = rellenarTodo(preparacion.preguntas)
          avisar(
            n > 0
              ? `Rellené ${n} de ${preparacion.preguntas.length} respuestas. Revísalas en el formulario.`
              : 'No encontré campos que coincidan con tus preguntas. Usa «Pegar en el campo elegido».',
            n > 0 ? 'ok' : 'err',
          )
          break
        }
        case 'pegar':
          if (!ultimoCampo || !document.contains(ultimoCampo)) {
            avisar('Primero haz clic en el campo del formulario donde va esta respuesta.', 'err')
          } else {
            escribir(ultimoCampo, pregunta.respuesta)
            avisar('Respuesta pegada.')
          }
          break
        case 'copiar':
          await navigator.clipboard.writeText(pregunta.respuesta)
          avisar('Copiada.')
          break
        case 'cv': {
          avisar('Generando el PDF…')
          const { nombre, base64 } = await enviar({ tipo: 'pdf', ofertaId: actual.id })
          if (adjuntar(nombre, base64)) {
            avisar(`CV adjuntado: ${nombre}. Comprueba que el portal lo muestre.`, 'ok')
            break
          }
          // Sin campo de archivo: el portal envía el CV guardado en tu perfil.
          descargar(nombre, base64)
          avisar(
            /computrabajo/.test(location.hostname)
              ? `Computrabajo no deja subir archivo al postular: «Enviar mi CV» manda el CV de tu perfil. Ya descargué ${nombre}. Antes de enviar: abre tu perfil en otra pestaña → «Mi CV» → adjunta/reemplaza el CV y pulsa ahí «📎 Adjuntar CV adaptado» (recordaré esta oferta) o sube el PDF descargado. Luego vuelve aquí y pulsa «Enviar mi CV».`
              : `Esta página no tiene campo para subir archivos. Descargué ${nombre}: súbelo donde el portal lo pida (o en tu perfil) y vuelve a pulsar aquí si aparece el campo.`,
            'ok',
          )
          break
        }
        case 'postulada':
          await enviar({ tipo: 'postulada', ofertaId: actual.id, conCVAdaptado: Boolean(preparacion.cv) })
          actual.estado = 'postulada'
          avisar('Marcada como postulada en tu app. ¡Suerte!')
          break
      }
    } catch (error) {
      avisar(error.message, 'err')
    }
  })

  boton.addEventListener('click', () => void abrir())

  // LinkedIn e Indeed cambian de oferta sin recargar la página: al cambiar la
  // URL se vuelve a reconocer la oferta.
  let urlPrevia = location.href
  setInterval(() => {
    if (location.href === urlPrevia) return
    urlPrevia = location.href
    if (ofertas.length && !panel.classList.contains('oculto')) {
      setTimeout(() => void elegir(mejorCoincidencia(ofertas)), 1200)
    }
  }, 1000)
})()
