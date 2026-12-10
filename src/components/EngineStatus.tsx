import type { EngineStatus as Status } from '../converter'
import { ENGINE_TEXT, UI_TEXT } from '../messages'
import { Notice } from './Notice'

export function EngineStatus({ engine }: { engine: Status }) {
  return (
    <div role="status">
      {engine === 'error' ? (
        <Notice
          action={
            <button type="button" onClick={() => location.reload()}>
              {UI_TEXT.reload}
            </button>
          }
        >
          {ENGINE_TEXT.error}
        </Notice>
      ) : (
        <p className="engine">{ENGINE_TEXT[engine]}</p>
      )}
    </div>
  )
}
