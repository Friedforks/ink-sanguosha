import type { FrontierPrint } from '../contract'
import { trail } from './trail-roster'
import { river } from './river-roster'
import { march } from './march-roster'
import { harbour } from './harbour-roster'
import { final } from './final-roster'
export const roster:FrontierPrint[]=[...final,...harbour,...march,...river,...trail,]
