import type { MissionControlApi } from '../shared/types'

declare global {
  interface Window {
    missionControl: MissionControlApi
  }
}

export {}
