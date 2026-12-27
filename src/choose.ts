// Which agent to use: the one the user picked while it is installed, else one that is ready.
type Found = { id: string; installed: boolean; signedIn: boolean }
export function choose(agents: Found[], agent: string, chosen?: boolean) {
  const mine = agents.find((a) => a.id === agent)
  if (mine?.installed && (mine.signedIn || chosen)) return agent
  return (agents.find((a) => a.installed && a.signedIn) ?? (mine?.installed ? mine : agents.find((a) => a.installed)))?.id ?? agent
}
