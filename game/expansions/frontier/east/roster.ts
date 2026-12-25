import type { FrontierPrint } from '../contract'
import {vanguard} from './vanguard-roster'

import {council} from './council-roster'

import {oaths} from './oaths-roster'

import {guards} from './guards-roster'

import {envoys} from './envoys-roster'

import {letters} from './letters-roster'

import {archives} from './archives-roster'

import {court} from './court-roster'

import {raiders} from './raiders-roster'

import {mercy} from './mercy-roster'

import {contests} from './contests-roster'

import {allies} from './allies-roster'

import {armor} from './armor-roster'

import {front} from './front-roster'

import {flotilla} from './flotilla-roster'

import {southern} from './southern-roster'

import {missions} from './missions-roster'

import {regents} from './regents-roster'

import {scholars} from './scholars-roster'

import {pairs} from './pairs-roster'

export const roster: FrontierPrint[] = [...council,...oaths,...guards,...envoys,...letters,...archives,...court,...raiders,...mercy,...contests,...allies,...armor,...front,...flotilla,...southern,...missions,...regents,...scholars,...pairs,...vanguard]
