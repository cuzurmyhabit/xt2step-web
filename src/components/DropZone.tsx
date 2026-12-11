import { UI_TEXT } from '../messages'

export function DropZone({ over, onFiles }: { over: boolean; onFiles: (files: File[]) => void }) {
  return (
    <label className={over ? 'drop over' : 'drop'}>
      <input
        type="file"
        accept=".x_t,.xmt_txt"
        multiple
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
      <strong>{UI_TEXT.dropTitle}</strong>
      <span>{UI_TEXT.dropHint}</span>
    </label>
  )
}
