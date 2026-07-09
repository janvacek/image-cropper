<script lang="ts">
  import { onMount } from 'svelte'

  type ImageState = {
    url: string
    name: string
    width: number
    height: number
    source: 'project' | 'local'
  }

  type ProjectImage = {
    path: string
    url: string
    name: string
  }

  type CropperSettings = {
    version: 1
    savedAt: string
    cropSize: number
    cornerRadius: number
    imageScale: number
    imageX: number
    imageY: number
    borderWidth: number
    borderColor: string
    shadowBlur: number
    shadowOffsetX: number
    shadowOffsetY: number
    shadowOpacity: number
    shadowColor: string
    exportFormat: 'png' | 'jpeg'
  }

  type SavedSetting = {
    fileName: string
    name: string
    settings: CropperSettings
  }

  const projectImageModules = import.meta.glob('./cropper-images/*.{png,jpg,jpeg,webp,gif,avif}', {
    eager: true,
    query: '?url',
    import: 'default',
  }) as Record<string, string>

  const bundledSettingModules = import.meta.glob('./cropper-settings/*.json', {
    eager: true,
    import: 'default',
  }) as Record<string, CropperSettings>

  const projectImages: ProjectImage[] = Object.entries(projectImageModules)
    .map(([path, url]) => ({
      path,
      url,
      name: cleanFileName(path.split('/').pop() ?? path),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'cs'))

  const bundledSettings: SavedSetting[] = Object.entries(bundledSettingModules)
    .map(([path, settings]) => {
      const fileName = path.split('/').pop() ?? path

      return {
        fileName,
        name: cleanFileName(fileName),
        settings,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'cs'))

  let fileInput: HTMLInputElement
  let settingsFileInput: HTMLInputElement
  let exportCanvas: HTMLCanvasElement
  let imageElement: HTMLImageElement
  let imageState: ImageState | null = null
  let imageObjectUrl: string | null = null
  let selectedProjectPath = projectImages[0]?.path ?? ''
  let imageScale = 1
  let imageX = 0
  let imageY = 0
  let cropSize = 420
  let cornerRadius = 50
  let borderWidth = 0
  let borderColor = '#111827'
  let shadowBlur = 0
  let shadowOffsetX = 0
  let shadowOffsetY = 0
  let shadowOpacity = 25
  let shadowColor = '#111827'
  let exportFormat: 'png' | 'jpeg' = 'png'
  let settingsName = 'moje-nastaveni'
  let savedSettings = bundledSettings
  let selectedSettingFileName = bundledSettings[0]?.fileName ?? ''
  let settingsMessage = bundledSettings.length > 0 ? 'Nastavení načtená z projektu.' : ''
  let isSavingSettings = false
  let isDragging = false
  let dragStartX = 0
  let dragStartY = 0
  let startImageX = 0
  let startImageY = 0
  let previewScale = 1

  $: previewSize = Math.min(cropSize, 520)
  $: previewScale = previewSize / cropSize
  $: radiusPx = Math.round((cropSize * cornerRadius) / 200)
  $: previewRadius = radiusPx * previewScale
  $: previewBorderWidth = borderWidth * previewScale
  $: fittedImageWidth = imageState ? imageState.width * imageScale * previewScale : 0
  $: fittedImageHeight = imageState ? imageState.height * imageScale * previewScale : 0
  $: fittedImageX = imageX * previewScale
  $: fittedImageY = imageY * previewScale
  $: shadowRgba = hexToRgba(shadowColor, shadowOpacity / 100)
  $: hasShadow = shadowOpacity > 0 && (shadowBlur > 0 || shadowOffsetX !== 0 || shadowOffsetY !== 0)
  $: shadowPadding = hasShadow
    ? Math.ceil(shadowBlur * 2 + Math.max(Math.abs(shadowOffsetX), Math.abs(shadowOffsetY), borderWidth))
    : 0
  $: previewBoxShadow = [
    'inset 0 0 0 1px rgba(17, 24, 39, 0.12)',
    hasShadow
      ? `${shadowOffsetX * previewScale}px ${shadowOffsetY * previewScale}px ${shadowBlur * previewScale}px ${shadowRgba}`
      : '',
  ]
    .filter(Boolean)
    .join(', ')
  $: exportExtension = exportFormat === 'jpeg' ? 'jpg' : 'png'

  onMount(() => {
    if (projectImages.length > 0) {
      loadProjectImage(projectImages[0])
    }

    refreshSavedSettings()
  })

  function openPicker() {
    fileInput.click()
  }

  function openSettingsPicker() {
    settingsFileInput.click()
  }

  function loadImage(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]

    if (!file) return

    const url = URL.createObjectURL(file)
    loadImageUrl(url, cleanFileName(file.name), 'local', true)
  }

  function selectProjectImage(event: Event) {
    const path = (event.currentTarget as HTMLSelectElement).value
    const image = projectImages.find((item) => item.path === path)

    if (image) loadProjectImage(image)
  }

  function loadProjectImage(image: ProjectImage) {
    selectedProjectPath = image.path
    loadImageUrl(image.url, image.name, 'project')
  }

  function loadImageUrl(url: string, name: string, source: ImageState['source'], isObjectUrl = false) {
    const img = new Image()

    img.onload = () => {
      if (imageObjectUrl && imageObjectUrl !== url) URL.revokeObjectURL(imageObjectUrl)
      imageObjectUrl = isObjectUrl ? url : null
      imageState = {
        url,
        name,
        width: img.naturalWidth,
        height: img.naturalHeight,
        source,
      }
      fitImage()
    }

    img.src = url
  }

  function fitImage() {
    if (!imageState) return

    imageScale = Math.max(cropSize / imageState.width, cropSize / imageState.height)
    imageX = (cropSize - imageState.width * imageScale) / 2
    imageY = (cropSize - imageState.height * imageScale) / 2
  }

  function centerImage() {
    if (!imageState) return

    imageX = (cropSize - imageState.width * imageScale) / 2
    imageY = (cropSize - imageState.height * imageScale) / 2
  }

  function beginDrag(event: PointerEvent) {
    if (!imageState) return

    isDragging = true
    dragStartX = event.clientX
    dragStartY = event.clientY
    startImageX = imageX
    startImageY = imageY
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }

  function dragImage(event: PointerEvent) {
    if (!isDragging) return

    imageX = startImageX + (event.clientX - dragStartX) / previewScale
    imageY = startImageY + (event.clientY - dragStartY) / previewScale
  }

  function endDrag() {
    isDragging = false
  }

  function zoomWithWheel(event: WheelEvent) {
    if (!imageState) return

    event.preventDefault()
    const previousScale = imageScale
    const nextScale = clamp(imageScale + (event.deltaY > 0 ? -0.04 : 0.04), 0.05, 8)
    const localX = event.offsetX / previewScale
    const localY = event.offsetY / previewScale

    imageScale = nextScale
    imageX = localX - ((localX - imageX) / previousScale) * nextScale
    imageY = localY - ((localY - imageY) / previousScale) * nextScale
  }

  async function refreshSavedSettings() {
    try {
      const response = await fetch('/api/settings')
      if (!response.ok) return

      const data = await response.json() as { settings?: SavedSetting[] }
      savedSettings = (data.settings ?? []).sort((a, b) => a.name.localeCompare(b.name, 'cs'))
      selectedSettingFileName ||= savedSettings[0]?.fileName ?? ''
      settingsMessage = savedSettings.length > 0 ? 'Nastavení načtená z projektu.' : 'Zatím není uložené žádné nastavení.'
    } catch {
      savedSettings = bundledSettings
    }
  }

  async function saveSettingsToProject() {
    isSavingSettings = true
    settingsMessage = 'Ukládám nastavení...'

    try {
      const response = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: settingsName,
          settings: createSettingsSnapshot(),
        }),
      })

      if (!response.ok) throw new Error('Save failed')

      const saved = await response.json() as SavedSetting
      await refreshSavedSettings()
      selectedSettingFileName = saved.fileName
      settingsMessage = `Uloženo do src/cropper-settings/${saved.fileName}`
    } catch {
      settingsMessage = 'Ukládání do projektu není dostupné. JSON můžete uložit přes Export JSON.'
    } finally {
      isSavingSettings = false
    }
  }

  function loadSelectedSetting() {
    const selected = savedSettings.find((setting) => setting.fileName === selectedSettingFileName)
    if (!selected) return

    applySettings(selected.settings)
    settingsName = selected.name
    settingsMessage = `Načteno nastavení ${selected.fileName}`
  }

  function exportSettingsFile() {
    const fileName = `${sanitizeFileName(settingsName)}.json`
    const blob = new Blob([`${JSON.stringify(createSettingsSnapshot(), null, 2)}\n`], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url
    link.download = fileName
    link.click()
    URL.revokeObjectURL(url)
    settingsMessage = `Exportováno jako ${fileName}`
  }

  async function importSettingsFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]

    if (!file) return

    try {
      const raw = await file.text()
      const settings = JSON.parse(raw) as CropperSettings
      applySettings(settings)
      settingsName = cleanFileName(file.name)
      settingsMessage = `Importováno nastavení ${file.name}`
    } catch {
      settingsMessage = 'Soubor se nepodařilo načíst jako platné JSON nastavení.'
    } finally {
      input.value = ''
    }
  }

  function createSettingsSnapshot(): CropperSettings {
    return {
      version: 1,
      savedAt: new Date().toISOString(),
      cropSize,
      cornerRadius,
      imageScale,
      imageX,
      imageY,
      borderWidth,
      borderColor,
      shadowBlur,
      shadowOffsetX,
      shadowOffsetY,
      shadowOpacity,
      shadowColor,
      exportFormat,
    }
  }

  function applySettings(settings: Partial<CropperSettings>) {
    cropSize = numberSetting(settings.cropSize, cropSize, 120, 1200)
    cornerRadius = numberSetting(settings.cornerRadius, cornerRadius, 0, 100)
    imageScale = numberSetting(settings.imageScale, imageScale, 0.05, 8)
    imageX = numberSetting(settings.imageX, imageX, -cropSize, cropSize)
    imageY = numberSetting(settings.imageY, imageY, -cropSize, cropSize)
    borderWidth = numberSetting(settings.borderWidth, borderWidth, 0, 80)
    borderColor = colorSetting(settings.borderColor, borderColor)
    shadowBlur = numberSetting(settings.shadowBlur, shadowBlur, 0, 160)
    shadowOffsetX = numberSetting(settings.shadowOffsetX, shadowOffsetX, -160, 160)
    shadowOffsetY = numberSetting(settings.shadowOffsetY, shadowOffsetY, -160, 160)
    shadowOpacity = numberSetting(settings.shadowOpacity, shadowOpacity, 0, 100)
    shadowColor = colorSetting(settings.shadowColor, shadowColor)
    exportFormat = settings.exportFormat === 'jpeg' ? 'jpeg' : 'png'
  }

  function exportImage() {
    if (!imageState || !exportCanvas || !imageElement) return

    const canvas = exportCanvas
    const context = canvas.getContext('2d')
    if (!context) return

    const padding = shadowPadding
    const outputSize = cropSize + padding * 2

    canvas.width = outputSize
    canvas.height = outputSize
    context.clearRect(0, 0, outputSize, outputSize)

    if (exportFormat === 'jpeg') {
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, outputSize, outputSize)
    }

    if (hasShadow) {
      context.save()
      context.shadowColor = shadowRgba
      context.shadowBlur = shadowBlur
      context.shadowOffsetX = shadowOffsetX
      context.shadowOffsetY = shadowOffsetY
      drawRoundedPath(context, padding, padding, cropSize, cropSize, radiusPx)
      context.fillStyle = exportFormat === 'jpeg' ? '#ffffff' : '#000000'
      context.fill()
      context.restore()

      if (exportFormat === 'png') {
        context.save()
        context.globalCompositeOperation = 'destination-out'
        drawRoundedPath(context, padding, padding, cropSize, cropSize, radiusPx)
        context.fillStyle = '#000000'
        context.fill()
        context.restore()
      }
    }

    context.save()
    drawRoundedPath(context, padding, padding, cropSize, cropSize, radiusPx)
    context.clip()
    context.drawImage(
      imageElement,
      padding + imageX,
      padding + imageY,
      imageState.width * imageScale,
      imageState.height * imageScale,
    )
    context.restore()

    if (borderWidth > 0) {
      const inset = borderWidth / 2
      drawRoundedPath(
        context,
        padding + inset,
        padding + inset,
        cropSize - borderWidth,
        cropSize - borderWidth,
        Math.max(0, radiusPx - inset),
      )
      context.strokeStyle = borderColor
      context.lineWidth = borderWidth
      context.stroke()
    }

    const mimeType = exportFormat === 'jpeg' ? 'image/jpeg' : 'image/png'
    const link = document.createElement('a')
    link.href = canvas.toDataURL(mimeType, 0.95)
    link.download = `${imageState.name}-crop.${exportExtension}`
    link.click()
  }

  function drawRoundedPath(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
  ) {
    const r = Math.min(radius, width / 2, height / 2)

    context.beginPath()
    context.moveTo(x + r, y)
    context.lineTo(x + width - r, y)
    context.arcTo(x + width, y, x + width, y + r, r)
    context.lineTo(x + width, y + height - r)
    context.arcTo(x + width, y + height, x + width - r, y + height, r)
    context.lineTo(x + r, y + height)
    context.arcTo(x, y + height, x, y + height - r, r)
    context.lineTo(x, y + r)
    context.arcTo(x, y, x + r, y, r)
    context.closePath()
  }

  function cleanFileName(fileName: string) {
    return fileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ')
  }

  function sanitizeFileName(value: string) {
    const normalized = value
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')

    return normalized || `nastaveni-${Date.now()}`
  }

  function hexToRgba(hex: string, alpha: number) {
    const normalized = hex.replace('#', '')
    const fullHex = normalized.length === 3
      ? normalized.split('').map((char) => char + char).join('')
      : normalized
    const value = Number.parseInt(fullHex, 16)
    const red = (value >> 16) & 255
    const green = (value >> 8) & 255
    const blue = value & 255

    return `rgba(${red}, ${green}, ${blue}, ${clamp(alpha, 0, 1)})`
  }

  function numberSetting(value: unknown, fallback: number, min: number, max: number) {
    return typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback
  }

  function colorSetting(value: unknown, fallback: string) {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback
  }

  function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value))
  }
</script>

<main class="cropper-shell">
  <section class="workspace" aria-label="Editor fotografie">
    <div class="preview-panel">
      <div class="preview-toolbar">
        <div>
          <p class="eyebrow">Cropper</p>
          <h1>Fotka do tvaru</h1>
        </div>
        <button class="secondary-button" type="button" on:click={openPicker}>Otevřít obrázek</button>
      </div>

      <button
        class:empty={!imageState}
        class="crop-preview"
        style:width={`${previewSize}px`}
        style:height={`${previewSize}px`}
        style:border-radius={`${previewRadius}px`}
        style:border-width={`${previewBorderWidth}px`}
        style:border-color={borderColor}
        style:box-shadow={!imageState ? 'none' : previewBoxShadow}
        type="button"
        aria-label="Náhled výřezu. Obrázek lze přetáhnout myší."
        on:pointerdown={beginDrag}
        on:pointermove={dragImage}
        on:pointerup={endDrag}
        on:pointercancel={endDrag}
        on:wheel={zoomWithWheel}
      >
        {#if imageState}
          <img
            bind:this={imageElement}
            alt="Vybraný obrázek"
            draggable="false"
            src={imageState.url}
            style:width={`${fittedImageWidth}px`}
            style:height={`${fittedImageHeight}px`}
            style:transform={`translate(${fittedImageX}px, ${fittedImageY}px)`}
          />
        {:else}
          <span>Vložte obrázky do src/cropper-images nebo vyberte lokální soubor</span>
        {/if}
      </button>

      <input
        bind:this={fileInput}
        accept="image/*"
        class="file-input"
        type="file"
        on:change={loadImage}
      />
      <input
        bind:this={settingsFileInput}
        accept="application/json,.json"
        class="file-input"
        type="file"
        on:change={importSettingsFile}
      />
    </div>

    <aside class="controls" aria-label="Nastavení výřezu">
      <div class="control-group file-summary">
        <span>Soubor</span>
        <strong>{imageState ? imageState.name : 'Nenahráno'}</strong>
        {#if imageState}
          <small>{imageState.width} x {imageState.height} px - {imageState.source === 'project' ? 'projekt' : 'lokální výběr'}</small>
        {/if}
      </div>

      <div class="project-picker">
        <div class="picker-head">
          <span>Obrázky v projektu</span>
          <small>{projectImages.length} ks</small>
        </div>

        {#if projectImages.length > 0}
          <select bind:value={selectedProjectPath} on:change={selectProjectImage}>
            {#each projectImages as image}
              <option value={image.path}>{image.name}</option>
            {/each}
          </select>

          <div class="thumb-grid" aria-label="Projektové obrázky">
            {#each projectImages as image}
              <button
                class:active-thumb={selectedProjectPath === image.path && imageState?.source === 'project'}
                type="button"
                title={image.name}
                on:click={() => loadProjectImage(image)}
              >
                <img alt={image.name} src={image.url} />
              </button>
            {/each}
          </div>
        {:else}
          <p class="empty-note">Složka src/cropper-images zatím neobsahuje žádný podporovaný obrázek.</p>
        {/if}
      </div>

      <div class="preset-settings">
        <div class="picker-head">
          <span>Nastavení</span>
          <small>{savedSettings.length} ks</small>
        </div>

        <label class="text-control">
          <span>Název</span>
          <input bind:value={settingsName} type="text" />
        </label>

        <label class="format-control">
          <span>Uložené presety</span>
          <select bind:value={selectedSettingFileName} disabled={savedSettings.length === 0}>
            {#if savedSettings.length === 0}
              <option value="">Žádné nastavení</option>
            {:else}
              {#each savedSettings as setting}
                <option value={setting.fileName}>{setting.name}</option>
              {/each}
            {/if}
          </select>
        </label>

        <div class="preset-actions">
          <button class="secondary-button" disabled={savedSettings.length === 0} type="button" on:click={loadSelectedSetting}>Načíst</button>
          <button class="secondary-button" disabled={isSavingSettings} type="button" on:click={saveSettingsToProject}>Uložit</button>
          <button class="secondary-button" type="button" on:click={openSettingsPicker}>Import JSON</button>
          <button class="secondary-button" type="button" on:click={exportSettingsFile}>Export JSON</button>
        </div>

        {#if settingsMessage}
          <p class="status-note">{settingsMessage}</p>
        {/if}
      </div>

      <label class="control-row">
        <span>Velikost výstupu</span>
        <input bind:value={cropSize} max="1200" min="120" step="10" type="range" on:change={fitImage} />
        <output>{cropSize}px</output>
      </label>

      <label class="control-row">
        <span>Radius</span>
        <input bind:value={cornerRadius} max="100" min="0" step="1" type="range" />
        <output>{cornerRadius}%</output>
      </label>

      <label class="control-row">
        <span>Přiblížení</span>
        <input bind:value={imageScale} disabled={!imageState} max="8" min="0.05" step="0.01" type="range" />
        <output>{imageScale.toFixed(2)}x</output>
      </label>

      <div class="position-grid">
        <label class="control-row compact">
          <span>X</span>
          <input bind:value={imageX} disabled={!imageState} max={cropSize} min={-cropSize} step="1" type="range" />
          <output>{Math.round(imageX)}px</output>
        </label>

        <label class="control-row compact">
          <span>Y</span>
          <input bind:value={imageY} disabled={!imageState} max={cropSize} min={-cropSize} step="1" type="range" />
          <output>{Math.round(imageY)}px</output>
        </label>
      </div>

      <div class="border-grid">
        <label class="control-row compact">
          <span>Rámeček</span>
          <input bind:value={borderWidth} max="80" min="0" step="1" type="range" />
          <output>{borderWidth}px</output>
        </label>

        <label class="color-control">
          <span>Barva</span>
          <input bind:value={borderColor} type="color" />
        </label>
      </div>

      <div class="shadow-settings">
        <div class="picker-head">
          <span>Stín</span>
          <small>{shadowPadding > 0 ? `+${shadowPadding * 2}px výstup` : 'vypnuto'}</small>
        </div>

        <label class="control-row compact">
          <span>Rozostření</span>
          <input bind:value={shadowBlur} max="160" min="0" step="1" type="range" />
          <output>{shadowBlur}px</output>
        </label>

        <div class="position-grid">
          <label class="control-row compact">
            <span>Posun X</span>
            <input bind:value={shadowOffsetX} max="160" min="-160" step="1" type="range" />
            <output>{shadowOffsetX}px</output>
          </label>

          <label class="control-row compact">
            <span>Posun Y</span>
            <input bind:value={shadowOffsetY} max="160" min="-160" step="1" type="range" />
            <output>{shadowOffsetY}px</output>
          </label>
        </div>

        <label class="control-row compact">
          <span>Průhlednost</span>
          <input bind:value={shadowOpacity} max="100" min="0" step="1" type="range" />
          <output>{shadowOpacity}%</output>
        </label>

        <label class="color-control">
          <span>Barva stínu</span>
          <input bind:value={shadowColor} type="color" />
        </label>
      </div>

      <label class="format-control">
        <span>Formát</span>
        <select bind:value={exportFormat}>
          <option value="png">PNG s průhledným okolím</option>
          <option value="jpeg">JPG s bílým pozadím</option>
        </select>
      </label>

      <div class="button-row">
        <button class="secondary-button" disabled={!imageState} type="button" on:click={centerImage}>Vycentrovat</button>
        <button class="secondary-button" disabled={!imageState} type="button" on:click={fitImage}>Vyplnit</button>
        <button class="primary-button" disabled={!imageState} type="button" on:click={exportImage}>Uložit obrázek</button>
      </div>
    </aside>
  </section>
</main>

<canvas bind:this={exportCanvas} class="export-canvas" aria-hidden="true"></canvas>
