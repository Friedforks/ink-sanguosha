import type { FrontierPrint } from '../contract'
import { vanguard } from './vanguard-roster'
import { court } from './court-roster'
import { regents } from './regents-roster'
import { campaign } from './campaign-roster'
import { nobles } from './nobles-roster'
import { borders } from './borders-roster'
import { dynasty } from './dynasty-roster'
export const roster:FrontierPrint[]=[...vanguard,...dynasty,...borders,...nobles,...campaign,...regents,...court]
