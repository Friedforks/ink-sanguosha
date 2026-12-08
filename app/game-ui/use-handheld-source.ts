import { useCallback, useEffect, useRef, useState } from 'react'
import { HandheldAudio } from './handheld-audio'
import { accessLibrary } from './score-player'

type LocalHandle = {
  getFile(): Promise<File>
  queryPermission(options: { mode: 'read' }): Promise<PermissionState>
  requestPermission(options: { mode: 'read' }): Promise<PermissionState>
}
type LocalPicker = (options: object) => Promise<LocalHandle[]>
const storeKey = 'handheld-file-reference'

export function useHandheldSource(
  onAttach: (pack?: HandheldAudio) => void,
  notice: (message: string) => void,
) {
  const [pack, setPack] = useState<HandheldAudio>()
  const [loading, setLoading] = useState(false)
  const [remembered, setRemembered] = useState(false)
  const previous = useRef<LocalHandle | null>(null)
  const pending = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  const mount = useCallback(
    async (file: File, id: number) => {
      const opened = await HandheldAudio.open(file)
      if (pending.current !== id) return
      setPack(opened)
      onAttach(opened)
    },
    [onAttach],
  )
  useEffect(() => {
    const counter = pending
    const id = counter.current
    ;(async () => {
      try {
        const row = await accessLibrary<{ handle?: LocalHandle } | undefined>(
          'readonly',
          (store) => store.get(storeKey),
        )
        if (!row?.handle || id !== counter.current) return
        previous.current = row.handle
        setRemembered(true)
        if (
          (await row.handle.queryPermission({ mode: 'read' })) === 'granted' &&
          id === counter.current
        ) {
          await mount(await row.handle.getFile(), id)
        }
      } catch {
        /* The user can reopen the original file if its location or permission changes. */
      }
    })()
    return () => {
      counter.current++
    }
  }, [mount])

  async function fileSelected(file: File, handle?: LocalHandle) {
    const id = ++pending.current
    setLoading(true)
    try {
      await mount(file, id)
      if (pending.current !== id) return
      previous.current = handle ?? null
      setRemembered(!!handle)
      try {
        if (handle)
          await accessLibrary('readwrite', (s) =>
            s.put({ scene: storeKey, handle }),
          )
        else await accessLibrary('readwrite', (s) => s.delete(storeKey))
      } catch {}
      notice(
        handle ? '已连接本机安装包。' : '已连接本机安装包，刷新后可重新选取。',
      )
    } catch (e) {
      if (pending.current === id)
        notice(e instanceof Error ? e.message : '读取安装包失败')
    } finally {
      if (pending.current === id) setLoading(false)
    }
  }
  async function choose(reconnect = false) {
    const picker = (window as Window & { showOpenFilePicker?: LocalPicker })
      .showOpenFilePicker
    if (!picker) {
      input.current?.click()
      return
    }
    try {
      let handle = reconnect ? previous.current : null
      if (
        handle &&
        (await handle.requestPermission({ mode: 'read' })) !== 'granted'
      )
        handle = null
      if (!handle)
        [handle] = await picker.call(window, {
          multiple: false,
          types: [
            {
              description: '三国杀移动版 Android 安装包',
              accept: { 'application/vnd.android.package-archive': ['.apk'] },
            },
          ],
        })
      if (handle) await fileSelected(await handle.getFile(), handle)
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
      input.current?.click()
    }
  }
  function disconnect() {
    pending.current++
    previous.current = null
    setRemembered(false)
    setPack(undefined)
    setLoading(false)
    onAttach()
    void accessLibrary('readwrite', (s) => s.delete(storeKey)).catch(() => {})
  }
  return { pack, loading, remembered, input, choose, fileSelected, disconnect }
}
