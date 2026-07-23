import type { ApcaChecks } from "../types";

// Implementação da fórmula APCA-W3 0.1.9 (Lc), sem dependência externa.
// https://github.com/Myndex/apca-w3 — constantes do modelo SAPC-4g.

const SA98G = {
  mainTRC: 2.4,
  sRco: 0.2126729,
  sGco: 0.7151522,
  sBco: 0.072175,
  normBG: 0.56,
  normTXT: 0.57,
  revTXT: 0.62,
  revBG: 0.65,
  blkThrs: 0.022,
  blkClmp: 1.414,
  scaleBoW: 1.14,
  scaleWoB: 1.14,
  loBoWoffset: 0.027,
  loWoBoffset: 0.027,
  deltaYmin: 0.0005,
  loClip: 0.1,
};

function screenLuminance({ r, g, b }: RGB): number {
  const trc = (c: number) => Math.pow(c, SA98G.mainTRC);
  return SA98G.sRco * trc(r) + SA98G.sGco * trc(g) + SA98G.sBco * trc(b);
}

function softClampBlack(y: number): number {
  return y > SA98G.blkThrs ? y : y + Math.pow(SA98G.blkThrs - y, SA98G.blkClmp);
}

// Retorna o valor Lc (positivo = texto escuro em fundo claro; negativo = inverso).
export function apcaContrast(foreground: RGB, background: RGB): number {
  let yTxt = softClampBlack(screenLuminance(foreground));
  let yBg = softClampBlack(screenLuminance(background));

  if (Math.abs(yBg - yTxt) < SA98G.deltaYmin) return 0;

  let sapc: number;
  let output: number;
  if (yBg > yTxt) {
    sapc = (Math.pow(yBg, SA98G.normBG) - Math.pow(yTxt, SA98G.normTXT)) * SA98G.scaleBoW;
    output = sapc < SA98G.loClip ? 0 : sapc - SA98G.loBoWoffset;
  } else {
    sapc = (Math.pow(yBg, SA98G.revBG) - Math.pow(yTxt, SA98G.revTXT)) * SA98G.scaleWoB;
    output = sapc > -SA98G.loClip ? 0 : sapc + SA98G.loWoBoffset;
  }
  return output * 100;
}

// Limiares do plugin de referência ("Visual Contrast"), avaliados sobre |Lc|.
export function apcaChecks(lc: number): ApcaChecks {
  const abs = Math.abs(lc);
  return {
    visible15: abs >= 15,
    anyText30: abs >= 30,
    largeText45: abs >= 45,
    bodyText60: abs >= 60,
    perfectBody75: abs >= 75,
    thinText90: abs >= 90,
  };
}
