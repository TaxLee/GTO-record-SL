import { restore, storageKey } from './evPractice'
import { createStudyProgress } from './studyProgress'

export const evProgress = createStudyProgress(storageKey, restore)
