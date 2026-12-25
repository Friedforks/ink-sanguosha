import type { FrontierRules } from '../contract'
import {common} from './common'
import {vanguardRules} from './vanguard'

import {councilRules} from './council'

import {oathsRules} from './oaths'

import {guardsRules} from './guards'

import {envoysRules} from './envoys'

import {lettersRules} from './letters'

import {archivesRules} from './archives'

import {courtRules} from './court'

import {raidersRules} from './raiders'

import {mercyRules} from './mercy'

import {contestsRules} from './contests'

import {alliesRules} from './allies'

import {armorRules} from './armor'

import {frontRules} from './front'

import {flotillaRules} from './flotilla'

import {southernRules} from './southern'

import {missionsRules} from './missions'

import {regentsRules} from './regents'

import {scholarsRules} from './scholars'

import {pairsRules} from './pairs'

export const rules: FrontierRules[] = [{handle:common},councilRules,oathsRules,guardsRules,envoysRules,lettersRules,archivesRules,courtRules,raidersRules,mercyRules,contestsRules,alliesRules,armorRules,frontRules,flotillaRules,southernRules,missionsRules,regentsRules,scholarsRules,pairsRules,vanguardRules]
