// Entrypoint for the make.fun Fastest Phone Normalizer bounty.
// The program itself lives in main.mjs: Node strips types from main.ts at
// every start, and keeping this file to one import keeps that cost minimal
// in a bounty ranked on CPU time. Do not inline the solver here.
import './main.mjs';
