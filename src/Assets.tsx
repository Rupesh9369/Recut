// Files the user keeps for any project: logos, music, clips. Only their places are kept, not copies.
import MediaFolders from './MediaFolders'

export default function Assets({ use }: { use(path: string): void }) {
  return (
    <div className="assets-page">
      <p>Every project gets its own folder here. Make folders of your own for logos, music and clips; click a file to use it in a new video.</p>
      <MediaFolders title="My Assets" use={use} />
    </div>
  )
}
