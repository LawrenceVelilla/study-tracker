import { useState } from 'react'
import type { Video } from '../../shared/types'
import { fmtDay, useAct, type ScreenProps } from './lib'

export function Videos({ state, onState }: Pick<ScreenProps, 'state' | 'onState'>) {
  const { act, error, busy } = useAct(onState)
  const videos = [...state.videos].sort((a, b) => b.id - a.id)

  return (
    <>
      <h2>Practice videos</h2>
      <form className="card video-form" onSubmit={async (e) => {
        e.preventDefault()
        const form = e.currentTarget
        const data = new FormData(form)
        const text = (name: string) => String(data.get(name))
        const details = { title: text('title'), description: text('description'), tags: text('tags').split(',') }
        if (await act(() => window.tracker.addVideo(data.get('file') as File, details))) form.reset()
      }}>
        <label>Video<input name="file" type="file" data-testid="video-file" accept=".mp4,.mov,.m4v,.webm" required /></label>
        <label>Title<input name="title" data-testid="video-title" placeholder="LeetCode 3, or anything else" maxLength={200} required autoComplete="off" /></label>
        <label className="wide">Description<textarea name="description" data-testid="video-description" rows={2} maxLength={2000} /></label>
        <label>Tags, separated by commas<input name="tags" data-testid="video-tags" placeholder="sliding window, redo" maxLength={300} autoComplete="off" /></label>
        <button type="submit" className="primary" data-testid="video-add" disabled={busy}>{busy ? 'Adding' : 'Add video'}</button>
        {error && <p className="error wide" role="alert">{error}</p>}
      </form>
      {videos.length > 0 && (
        <ul className="videos">
          {videos.map((v) => <Item key={v.id} video={v} busy={busy} onDelete={() => act(() => window.tracker.deleteVideo(v.id))} />)}
        </ul>
      )}
    </>
  )
}

function Item({ video, busy, onDelete }: { video: Video; busy: boolean; onDelete: () => void }) {
  const [broken, setBroken] = useState(false)
  return (
    <li className="card" data-testid={`video-${video.id}`}>
      {broken
        ? <p className="muted">This video can't be played. Its file may be missing, or in a format the app can't read.</p>
        : <video src={`practice://video/${video.file}`} controls preload="metadata" aria-label={video.title} onError={() => setBroken(true)} />}
      <h3>{video.title}</h3>
      {video.description && <p>{video.description}</p>}
      {video.tags.length > 0 && <ul className="tags" aria-label="Tags">{video.tags.map((t) => <li key={t} className="tag">{t}</li>)}</ul>}
      <p className="video-foot muted">
        {fmtDay(video.date)}
        <button className="quiet" disabled={busy} aria-label={`Move ${video.title} to the Trash`} onClick={onDelete}>Move to Trash</button>
      </p>
    </li>
  )
}
