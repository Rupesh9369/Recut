// The camera LUTs that ship with the app, read when first asked for.
import sony from './occ/luts/Sony_Slog3_s709.cube?raw'
import canon from './occ/luts/CinemaGamut_CanonLog3-to-Canon709_33_Ver.1.0.cube?raw'
import { readCube, type Cubes } from './grade'

export const INPUT_LUTS = ['Sony S-Log3 to 709', 'Canon Log3 to 709']
let made: Cubes | null = null
export const cubes = (): Cubes => (made ??= { [INPUT_LUTS[0]]: readCube(sony), [INPUT_LUTS[1]]: readCube(canon) })
