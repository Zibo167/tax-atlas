import type { ReactNode } from 'react'
import { DataContext, useAtlasState } from './studioState'

export function DataProvider({ children }: { children: ReactNode }) {
  const data = useAtlasState()
  return <DataContext.Provider value={data}>{children}</DataContext.Provider>
}
