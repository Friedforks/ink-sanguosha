import { createRoot } from 'react-dom/client'
import { maintainSession } from './session'
import '../../app/globals.css'

const query = new URLSearchParams(location.search)
void maintainSession().finally(() => {
  const screen = query.has('balance')
    ? import('./balance')
    : query.has('admin')
      ? import('./moderation')
      : query.has('review')
        ? import('./review')
        : query.has('practice')
          ? import('./practice')
          : query.has('platform')
            ? import('./platform')
            : import('../../app/page')
  void screen.then(({ default: Screen }) =>
    createRoot(document.getElementById('root')!).render(<Screen />),
  )
})
